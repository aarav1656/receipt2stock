// A real buy on Base mainnet against a running app (npm run build && npm start), fed with your own receipt email.
//   node --env-file=../.env scripts/live-buy.mjs my-receipt.eml
// Needs in ../.env: AGENT_PRIVATE_KEY (holding ETH for gas and USDC), DEMO_USER_KEY, NEXT_PUBLIC_BUYER_ADDRESS.
import { readFileSync } from "node:fs";
import { createPublicClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import { onboard } from "./flow.mjs";

const files = process.argv.slice(2);
if (!files.length) throw new Error("pass at least one .eml file");
const transport = http(process.env.NEXT_PUBLIC_RPC_URL ?? "https://mainnet.base.org");
const user = await onboard({
  chain: createPublicClient({ chain: base, transport }),
  transport,
  agent: privateKeyToAccount(process.env.AGENT_PRIVATE_KEY),
  userKey: process.env.DEMO_USER_KEY,
  app: process.env.APP_URL ?? "http://localhost:3000",
  spender: process.env.NEXT_PUBLIC_BUYER_ADDRESS,
  fund: 3_000_000n,
});
for (const file of files) console.log(file, JSON.stringify(await user.deliver(readFileSync(file))));
