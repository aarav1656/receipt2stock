// A real buy on Base mainnet against a running app (npm run build && npm start).
//   node --env-file=../.env scripts/live-buy.mjs test/receipts/starbucks.jpg
// Needs in ../.env: AGENT_PRIVATE_KEY (holding ETH for gas and USDC), DEMO_USER_KEY, NEXT_PUBLIC_BUYER_ADDRESS.
import { createPublicClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import { run } from "./flow.mjs";

const receipts = process.argv.slice(2);
if (!receipts.length) throw new Error("pass at least one receipt image");
const transport = http(process.env.NEXT_PUBLIC_RPC_URL ?? "https://mainnet.base.org");
await run({
  chain: createPublicClient({ chain: base, transport }),
  transport,
  agent: privateKeyToAccount(process.env.AGENT_PRIVATE_KEY),
  userKey: process.env.DEMO_USER_KEY,
  app: process.env.APP_URL ?? "http://localhost:3000",
  spender: process.env.NEXT_PUBLIC_BUYER_ADDRESS,
  receipts,
  fund: 3_000_000n,
  pct: 10,
});
