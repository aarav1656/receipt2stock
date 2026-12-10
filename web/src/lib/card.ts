import "server-only";
import { isHash, isAddressEqual, parseEventLogs, type Hex } from "viem";
import { BUYER, buyerAbi, client, stockAbi, toShares } from "./chain";

// Everything on a card is read from the chain, so a card cannot be made up.
export async function purchase(tx: string) {
  if (!BUYER || !isHash(tx)) return null;
  const mined = await client.getTransactionReceipt({ hash: tx as Hex }).catch(() => null);
  if (mined?.status !== "success") return null;
  const [bought] = parseEventLogs({ abi: buyerAbi, logs: mined.logs, eventName: "Bought" }).filter((l) => isAddressEqual(l.address, BUYER!));
  if (!bought) return null;
  const { stock, stockOut, usdcSpent, memo, account } = bought.args;
  const [symbol, multiplier] = await Promise.all([
    client.readContract({ address: stock, abi: stockAbi, functionName: "symbol" }),
    client.readContract({ address: stock, abi: stockAbi, functionName: "multiplier" }),
  ]);
  const held = toShares(stockOut, multiplier);
  const sh = held.toFixed(held < 0.001 ? 6 : 4);
  const name = symbol.replace(/c$/, "");
  return { line: `I bought ${memo} and now own ${sh} ${name}`, memo, symbol, sh, usdc: Number(usdcSpent) / 1e6, account, tx };
}
