// One guarded buy of one stock under the user's spend permission, or under their USDC approval and weekly limit.
import { createWalletClient, erc20Abi, getAddress, parseEventLogs, type Address, type Hex } from "viem";
import { nonceManager, privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import { BUYER, DATA_SUFFIX, USDC, buyerAbi, client, navAbi, stockAbi, transport } from "./chain";
import { market, navFeeds, overpriced, reference, tokens } from "./market.mjs";
import { swapCalldata } from "./route.mjs";

export type Permission = {
  account: Address; spender: Address; token: Address; allowance: string;
  period: number; start: number; end: number; salt: string; extraData: Hex;
};

export const isUsed = (account: Address, id: Hex) =>
  client.readContract({ address: BUYER!, abi: buyerAbi, functionName: "used", args: [account, id] });

export type Grant = { permission: Permission; signature: Hex } | null; // null: the USDC approval and weekly limit

// the wallet's side of the allowance path, checked first so the feed can say what to fix
async function ready(account: Address, amount: bigint) {
  const usdc = { address: USDC, abi: erc20Abi } as const;
  const [left, approved, held] = await Promise.all([
    client.readContract({ address: BUYER!, abi: buyerAbi, functionName: "spendable", args: [account] }),
    client.readContract({ ...usdc, functionName: "allowance", args: [account, BUYER!] }),
    client.readContract({ ...usdc, functionName: "balanceOf", args: [account] }),
  ]);
  if (left < amount) throw new Error("this week's limit is used up or revoked");
  if (approved < amount) throw new Error("the USDC approval is used up or revoked");
  if (held < amount) throw new Error("not enough USDC in your wallet");
}

export async function execute(owner: Address, grant: Grant, symbol: string, amount: bigint, id: Hex, memo: string) {
  if (!BUYER) throw new Error("NEXT_PUBLIC_BUYER_ADDRESS is not set");
  const key = process.env.AGENT_PRIVATE_KEY as Hex | undefined;
  if (!key) throw new Error("AGENT_PRIVATE_KEY is not set");

  const token = (await tokens()).find((t: { symbol: string }) => t.symbol === symbol);
  if (!token) throw new Error(symbol + " is not listed by Coinbase");
  const stock = getAddress(token.contract_address);
  const feed = (await navFeeds()).get(stock.toLowerCase()) as Address | undefined;
  const nav = feed ? Number((await client.readContract({ address: feed, abi: navAbi, functionName: "latestRoundData" }))[1]) / 1e8 : null;
  const m = await market(token, amount);
  if (!m.quote) throw new Error(m.reason as string);
  const dear = overpriced(m.price as number, await reference(token, nav));
  if (dear) throw new Error(dear);
  if (!(await client.readContract({ address: BUYER, abi: buyerAbi, functionName: "listed", args: [stock] }))) throw new Error(symbol + " is not on the agent's buy list");

  const account = getAddress(owner);
  if (!grant) await ready(account, amount);
  const agent = privateKeyToAccount(key, { nonceManager });
  const wallet = createWalletClient({ account: agent, chain: base, transport });
  const amountOut = m.quote.amountOut as bigint;
  const swapData = (await swapCalldata(m.quote.summary, BUYER, account)) as Hex;
  const uiOf = () => client.readContract({ address: stock, abi: stockAbi, functionName: "balanceOfUI", args: [account] });
  const before = await uiOf();

  const order = [amount, stock, (amountOut * 99n) / 100n, id, memo, swapData] as const;
  const call = { account: agent, address: BUYER, abi: buyerAbi, dataSuffix: DATA_SUFFIX };
  const { request } = grant
    ? await client.simulateContract({
        ...call,
        functionName: "buy",
        args: [
          {
            account,
            spender: getAddress(grant.permission.spender),
            token: USDC,
            allowance: BigInt(grant.permission.allowance),
            period: grant.permission.period,
            start: grant.permission.start,
            end: grant.permission.end,
            salt: BigInt(grant.permission.salt),
            extraData: grant.permission.extraData,
          },
          grant.signature,
          ...order,
        ],
      })
    : await client.simulateContract({ ...call, functionName: "buyFromAllowance", args: [account, ...order] });
  // pool hooks require spare gas that varies with the block, and unused gas is not charged
  const gas = await client.estimateContractGas(request as Parameters<typeof client.estimateContractGas>[0]);
  try {
    const hash = await wallet.writeContract({ ...(request as Parameters<typeof wallet.writeContract>[0]), gas: (gas * 3n) / 2n + 200_000n });
    const mined = await client.waitForTransactionReceipt({ hash, timeout: 90_000 });
    if (mined.status !== "success") throw new Error("the buy reverted onchain: " + hash);
    const [bought] = parseEventLogs({ abi: buyerAbi, logs: mined.logs, eventName: "Bought" });
    const after = await uiOf();
    if (!bought || after <= before) throw new Error("no stock arrived for " + hash);
    return { tx: hash, shares: Number(after - before) / 10 ** token.decimals, usdc: Number(bought.args.usdcSpent) / 1e6 };
  } catch (e) {
    // from here the transaction may exist, so the caller must not assume nothing was spent
    throw Object.assign(e as Error, { sent: true });
  }
}
