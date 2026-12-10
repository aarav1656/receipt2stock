// End to end on a Base mainnet fork: a receipt photo goes into the real app, a real B20 stock token comes out
// in a real Coinbase Smart Wallet through a Spend Permission.
//   node scripts/e2e-anvil.mjs <receipt.jpg> [more receipts]
// Needs anvil >= 1.9.0 (ANVIL_BIN), `forge build` in ../contracts, and AI_GATEWAY_API_KEY or OPENROUTER_API_KEY.
import { spawn, execFileSync } from "node:child_process";
import { existsSync, readFileSync, openSync } from "node:fs";
import assert from "node:assert/strict";
import { createPublicClient, createWalletClient, http, getContractAddress, parseAbi } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import { run } from "./flow.mjs";
import { USDC } from "../src/lib/route.mjs";

const web = new URL("..", import.meta.url).pathname;
if (existsSync(web + "../.env")) process.loadEnvFile(web + "../.env");
const WHALE = "0xBBBBBbbBBb9cC5e90e3b3Af64bdAF62C37EEFFCb"; // Morpho Blue
const RPC = "http://127.0.0.1:8545";
const APP = "http://localhost:3123";
const receipts = process.argv.slice(2);
assert.ok(receipts.length, "pass at least one receipt image");

const children = [];
const start = (cmd, args, env, log) => {
  const out = openSync(log, "w");
  const child = spawn(cmd, args, { cwd: web, env, stdio: ["ignore", out, out] });
  children.push(child);
  return child;
};
const until = async (url, init) => {
  for (let i = 0; i < 90; i++) {
    if (await fetch(url, init).then(() => true, () => false)) return;
    await new Promise((f) => setTimeout(f, 1000));
  }
  throw new Error("nothing answered at " + url);
};

try {
  start(process.env.ANVIL_BIN ?? "anvil", ["--fork-url", process.env.FORK_URL ?? "https://mainnet.base.org", "--port", "8545"], process.env, "/tmp/r2s-anvil.log");
  await until(RPC);
  const chain = createPublicClient({ chain: base, transport: http(RPC) });
  const anvil = (method, params) => chain.request({ method, params });

  const agentKey = generatePrivateKey();
  const agent = privateKeyToAccount(agentKey);
  await anvil("anvil_setBalance", [agent.address, "0xde0b6b3a7640000"]);
  const env = {
    ...process.env,
    AGENT_PRIVATE_KEY: agentKey,
    SESSION_SECRET: generatePrivateKey(),
    NEXT_PUBLIC_RPC_URL: RPC,
    NEXT_PUBLIC_BUILDER_CODE: process.env.NEXT_PUBLIC_BUILDER_CODE ?? "",
    NEXT_PUBLIC_BUYER_ADDRESS: getContractAddress({ from: agent.address, nonce: BigInt(await chain.getTransactionCount({ address: agent.address })) }),
    ALLOW_UNKNOWN_COUNTRY: "1",
  };
  console.log(execFileSync("node", ["scripts/deploy.mjs"], { cwd: web, env, encoding: "utf8" }));
  execFileSync("npx", ["next", "build"], { cwd: web, env, stdio: ["ignore", openSync("/tmp/r2s-build.log", "w"), "inherit"] });
  start("npx", ["next", "start", "-p", "3123"], env, "/tmp/r2s-app.log");
  await until(APP);

  // the agent wallet starts with 20 USDC from a large holder, as a funded mainnet agent would
  const wallet = createWalletClient({ chain: base, transport: http(RPC) });
  await anvil("anvil_impersonateAccount", [WHALE]);
  await anvil("anvil_setBalance", [WHALE, "0xde0b6b3a7640000"]);
  const erc20 = parseAbi(["function transfer(address,uint256) returns (bool)"]);
  await chain.waitForTransactionReceipt({ hash: await wallet.writeContract({ account: WHALE, address: USDC, abi: erc20, functionName: "transfer", args: [agent.address, 20_000_000n] }) });

  await run({ chain, transport: http(RPC), agent, userKey: generatePrivateKey(), app: APP, spender: env.NEXT_PUBLIC_BUYER_ADDRESS, receipts, fund: 20_000_000n });
  console.log("\nE2E PASS");
} finally {
  for (const c of children) c.kill();
}
process.exit(0);
