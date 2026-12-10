// Deploys ReceiptBuyer and lists every token in data/markets.json. Deployer and agent are AGENT_PRIVATE_KEY.
// Usage: (cd contracts && forge build) && node --env-file=../.env scripts/deploy.mjs
// Re-list on an existing deployment: set NEXT_PUBLIC_BUYER_ADDRESS and pass --list-only.
import { readFileSync } from "node:fs";
import { createPublicClient, createWalletClient, formatEther, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import { Attribution } from "ox/erc8021";
import { ROUTER, USDC } from "../src/lib/route.mjs";

const PERMISSIONS = "0xf85210B21cC50302F477BA56686d2019dC9b67Ad";
const artifact = JSON.parse(readFileSync(new URL("../../contracts/out/ReceiptBuyer.sol/ReceiptBuyer.json", import.meta.url)));
const { buyable } = JSON.parse(readFileSync(new URL("../data/markets.json", import.meta.url)));

const code = process.env.NEXT_PUBLIC_BUILDER_CODE;
const dataSuffix = code ? Attribution.toDataSuffix({ codes: [code] }) : undefined;
const transport = http(process.env.NEXT_PUBLIC_RPC_URL ?? "https://mainnet.base.org");
const account = privateKeyToAccount(process.env.AGENT_PRIVATE_KEY);
const client = createPublicClient({ chain: base, transport });
const wallet = createWalletClient({ account, chain: base, transport });

console.log("deployer", account.address, formatEther(await client.getBalance({ address: account.address })), "ETH");
let address = process.argv.includes("--list-only") ? process.env.NEXT_PUBLIC_BUYER_ADDRESS : undefined;
if (!address) {
  const hash = await wallet.deployContract({ abi: artifact.abi, bytecode: artifact.bytecode.object, args: [USDC, PERMISSIONS, ROUTER, account.address, account.address], dataSuffix });
  const mined = await client.waitForTransactionReceipt({ hash });
  if (mined.status !== "success") throw new Error("deploy reverted " + hash);
  address = mined.contractAddress;
  console.log("ReceiptBuyer", address, "tx", hash);
}
for (let i = 0; i < buyable.length; i += 100) {
  const batch = buyable.slice(i, i + 100).map((m) => m.address);
  const hash = await wallet.writeContract({ address, abi: artifact.abi, functionName: "setListed", args: [batch, true], dataSuffix });
  if ((await client.waitForTransactionReceipt({ hash })).status !== "success") throw new Error("listing reverted " + hash);
  console.log("listed", i + batch.length, "of", buyable.length, hash);
}
console.log("NEXT_PUBLIC_BUYER_ADDRESS=" + address);
