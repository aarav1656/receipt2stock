import "server-only";
import { createWalletClient, getAddress, parseEventLogs, type Address, type Hex } from "viem";
import { nonceManager, privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import { BUYER, DATA_SUFFIX, USDC, buyerAbi, client, navAbi, stockAbi, transport } from "./chain";
import { findToken, market, navFeeds, overpriced, reference, tokens } from "./market.mjs";
import { buyAmount, extract, MIN_USDC, receiptId, toUsd } from "./receipt.mjs";
import { swapCalldata } from "./route.mjs";

export type Permission = {
  account: Address; spender: Address; token: Address; allowance: string;
  period: number; start: number; end: number; salt: string; extraData: Hex;
};

export type BuyRequest = {
  image?: string;
  text?: string;
  pct: number;
  cap: number;
  permission?: Permission;
  signature?: Hex;
};

export async function handleReceipt(req: BuyRequest) {
  const receipt = await extract(req);
  const token = findToken(await tokens(), receipt.ticker, receipt.company);
  if (!token) return { status: "no-stock" as const, receipt };

  const stock = getAddress(token.contract_address);
  const symbol = token.symbol as string;
  const usd = await toUsd(receipt.total, receipt.currency);
  const amount = buyAmount(usd, req.pct, req.cap);
  const found = { receipt, symbol, name: token.name as string, stock, totalUsd: usd, usdc: Number(amount) / 1e6 };
  if (amount < MIN_USDC) return { status: "too-small" as const, ...found };

  const feed = (await navFeeds()).get(stock.toLowerCase()) as Address | undefined;
  const nav = feed ? Number((await client.readContract({ address: feed, abi: navAbi, functionName: "latestRoundData" }))[1]) / 1e8 : null;
  const m = await market(token, amount);
  if (!m.quote) return { status: "no-market" as const, reason: m.reason as string, ...found };
  const ref = await reference(token, nav);
  const dear = overpriced(m.price as number, ref);
  if (dear) return { status: "no-market" as const, reason: dear, ...found };

  const multiplier = await client.readContract({ address: stock, abi: stockAbi, functionName: "multiplier" });
  const priced = { ...found, price: m.price as number, reference: ref as number, shares: (Number(amount) / 1e6 / (m.price as number)) * (Number(multiplier) / 1e18) };

  const { permission, signature } = req;
  if (!permission || !signature || !BUYER) return { status: "preview" as const, ...priced };

  const account = getAddress(permission.account);
  const id = receiptId(receipt, req) as Hex;
  const [listed, used] = await Promise.all([
    client.readContract({ address: BUYER, abi: buyerAbi, functionName: "listed", args: [stock] }),
    client.readContract({ address: BUYER, abi: buyerAbi, functionName: "used", args: [account, id] }),
  ]);
  if (!listed) return { status: "no-market" as const, reason: "not on the agent's buy list yet", ...priced };
  if (used) return { status: "already" as const, ...priced };

  const key = process.env.AGENT_PRIVATE_KEY as Hex | undefined;
  if (!key) throw new Error("AGENT_PRIVATE_KEY is not set");
  const agent = privateKeyToAccount(key, { nonceManager });
  const wallet = createWalletClient({ account: agent, chain: base, transport });

  const amountOut = m.quote.amountOut as bigint;
  const swapData = (await swapCalldata(m.quote.summary, BUYER, account)) as Hex;
  const uiOf = () => client.readContract({ address: stock, abi: stockAbi, functionName: "balanceOfUI", args: [account] });
  const before = await uiOf();

  const { request } = await client.simulateContract({
    account: agent,
    address: BUYER,
    abi: buyerAbi,
    functionName: "buy",
    args: [
      {
        account,
        spender: getAddress(permission.spender),
        token: USDC,
        allowance: BigInt(permission.allowance),
        period: permission.period,
        start: permission.start,
        end: permission.end,
        salt: BigInt(permission.salt),
        extraData: permission.extraData,
      },
      signature,
      amount,
      stock,
      (amountOut * 99n) / 100n,
      id,
      receipt.item,
      swapData,
    ],
    dataSuffix: DATA_SUFFIX,
  });
  // pool hooks require spare gas that varies with the block, and unused gas is not charged
  const gas = await client.estimateContractGas(request);
  const hash = await wallet.writeContract({ ...request, gas: (gas * 3n) / 2n + 200_000n });
  const mined = await client.waitForTransactionReceipt({ hash, timeout: 90_000 });
  if (mined.status !== "success") throw new Error("the buy reverted onchain: " + hash);
  const [bought] = parseEventLogs({ abi: buyerAbi, logs: mined.logs, eventName: "Bought" });
  const after = await uiOf();
  if (!bought || after <= before) throw new Error("no stock arrived for " + hash);

  return {
    status: "bought" as const,
    ...priced,
    shares: Number(after - before) / 10 ** token.decimals,
    balance: Number(after) / 10 ** token.decimals,
    usdc: Number(bought.args.usdcSpent) / 1e6,
    tx: hash,
  };
}
