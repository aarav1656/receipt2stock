// Creates ../.env (chmod 600) with a dedicated agent wallet and session secret. Prints only the address.
import { appendFileSync, existsSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const path = new URL("../../.env", import.meta.url).pathname;
if (existsSync(path)) {
  process.loadEnvFile(path);
} else {
  execFileSync("git", ["check-ignore", "-q", path], { cwd: new URL("../..", import.meta.url).pathname }); // throws if .env would be committed
  const key = generatePrivateKey();
  writeFileSync(path, `AGENT_PRIVATE_KEY=${key}\nSESSION_SECRET=${randomBytes(32).toString("hex")}\n`, { mode: 0o600 });
  process.env.AGENT_PRIVATE_KEY = key;
}
if (!process.env.DEMO_USER_KEY) appendFileSync(path, `DEMO_USER_KEY=${generatePrivateKey()}\n`); // owner of the live-buy.mjs smart wallet
console.log("agent wallet", privateKeyToAccount(process.env.AGENT_PRIVATE_KEY).address);
