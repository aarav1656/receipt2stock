// End to end on a Base mainnet fork: real signed merchant emails go into the running app and real B20 stock
// tokens come out in the user's wallet, with no action by the user after onboarding.
//   node scripts/e2e-anvil.mjs            a Coinbase Smart Wallet with a Spend Permission
//   node scripts/e2e-anvil.mjs --eoa      a plain wallet with a USDC approval and a weekly limit
//   node scripts/e2e-anvil.mjs --smtp     first sends the Apple email over real SMTP to the hosted inbox
//   node scripts/e2e-anvil.mjs --composio the inbox journey through Composio instead of our own Google OAuth client
// Each run ends with a second user who connects a mailbox: history shows and never buys, a new receipt buys.
// Needs anvil >= 1.9.0 (ANVIL_BIN) and `forge build` in ../contracts.
import { spawn, execFileSync } from "node:child_process";
import { existsSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { connect } from "node:net";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { createPublicClient, createWalletClient, http, getContractAddress, parseAbi } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import { erc20, limitAbi, onboard } from "./flow.mjs";
import { fixture } from "./mail-fixtures.mjs";
import { smtpSend } from "./smtp-send.mjs";
import { SCOPE } from "../src/lib/inbox.mjs";
import { USDC } from "../src/lib/route.mjs";

const web = new URL("..", import.meta.url).pathname;
if (existsSync(web + "../.env")) process.loadEnvFile(web + "../.env");
const WHALE = "0xBBBBBbbBBb9cC5e90e3b3Af64bdAF62C37EEFFCb"; // Morpho Blue
const SHOP = "0x" + "5a".repeat(20); // stands for the address a user pays in a shop
const RPC = "http://127.0.0.1:8555";
const APP = "http://localhost:3105";
const MAIL = 8556; // stands in for Google's token and Gmail endpoints, serving the real signed sample mail
const DATA = "/tmp/r2s-e2e-data";
const overSmtp = process.argv.includes("--smtp");
const eoa = process.argv.includes("--eoa");
const viaGoogle = !process.argv.includes("--composio"); // our own OAuth client is the default

// the mailbox of the second user: whatever is pushed here is what Gmail returns
const mailbox = [];
let ended = 0; // grants given up: a revoke at Google, or a deleted Composio connection
let linkedCallback = "";
const gmail = (path) => {
  if (path.startsWith("profile")) return { emailAddress: "buyer@example.com" };
  const id = path.match(/^messages\/(\w+)/)?.[1];
  if (id) return { raw: mailbox.find((m) => m.id === id).raw.toString("base64url") };
  return { messages: mailbox.map((m) => ({ id: m.id })) };
};
const mail = createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  const json = (body) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(body));
  let text = "";
  for await (const chunk of req) text += chunk;
  // Composio
  if (url.pathname === "/api/v3.1/connected_accounts/link") {
    linkedCallback = JSON.parse(text).callback_url;
    return json({ redirect_url: "https://connect.composio.dev/link/e2e", connected_account_id: "ca_e2e" });
  }
  if (url.pathname === "/api/v3.1/connected_accounts/ca_e2e") return req.method === "DELETE" ? (ended++, json({ success: true })) : json({ status: "ACTIVE" });
  if (url.pathname === "/api/v3.1/tools/execute/proxy") return json({ status: 200, headers: {}, data: gmail(JSON.parse(text).endpoint.split("/users/me/")[1]) });
  // Google
  if (url.pathname === "/token") return json({ access_token: "access-e2e", refresh_token: "refresh-e2e", scope: SCOPE });
  if (url.pathname === "/revoke") return (ended++, json({}));
  if (req.headers.authorization !== "Bearer access-e2e") return res.writeHead(401).end();
  return json(gmail(url.pathname.split("/users/me/")[1] + url.search));
});

async function inboxJourney({ chain, agent, env, anvil, ui }) {
  const userKey = generatePrivateKey();
  await anvil("anvil_setBalance", [privateKeyToAccount(userKey).address, "0xde0b6b3a7640000"]);
  const user = await onboard({
    chain, transport: http(RPC), agent, userKey, eoa, app: APP, spender: env.NEXT_PUBLIC_BUYER_ADDRESS,
    fund: 20_000_000n, settings: { mode: "flat", flat: 1, threshold: 1 },
  });
  const view = async () => (await user.api("GET")).body.user;
  const usdc = () => user.usdcOf(user.address);
  const start0 = await usdc();
  const post = (path, body, session = user.session) => fetch(APP + path, { method: "POST", headers: { "x-session": session }, body: JSON.stringify({ account: user.address, ...body }) });

  assert.equal((await post("/api/inbox", { provider: "gmail" }, "forged")).status, 401, "no session, no connect link");
  // starts a connection and returns the address the consent screen would send this browser back to
  const start = async () => {
    const r = await post("/api/inbox", { provider: "gmail" });
    assert.equal(r.status, 200);
    const consent = new URL((await r.json()).url);
    const cookie = r.headers.get("set-cookie").split(";")[0];
    if (viaGoogle) {
      assert.equal(consent.searchParams.get("scope"), SCOPE);
      return { cookie, back: APP + "/api/inbox/callback?code=e2e&state=" + encodeURIComponent(consent.searchParams.get("state")) };
    }
    return { cookie, back: linkedCallback + "&status=success&connected_account_id=ca_e2e" };
  };
  const callback = async (back, cookie) => {
    const r = await fetch(back, { headers: cookie ? { cookie } : {}, redirect: "manual" });
    assert.equal(r.status, 303);
    return new URL(r.headers.get("location")).searchParams.get("inbox");
  };

  // a consent link opened in another browser, or a state naming another wallet, connects nothing
  const stolen = await start();
  assert.equal(await callback(stolen.back, ""), "failed");
  if (!viaGoogle) {
    assert.equal(ended, 1, "the grant made through a link opened elsewhere is deleted");
    assert.equal(await callback(stolen.back, stolen.cookie), "failed", "and its starter cannot claim it");
    const swapped = await start();
    assert.equal(await callback(swapped.back.replace("ca_e2e", "ca_someone_else"), swapped.cookie), "failed");
  }
  const mine = await start();
  assert.equal(await callback(mine.back.replace(/state=0x../, "state=0x00"), mine.cookie), "failed");
  assert.equal((await view()).sources.inboxes.length, 0);
  assert.equal((await view()).sources.access, viaGoogle ? "read" : "full");

  const endedBefore = ended;
  mailbox.push({ id: "01", raw: await fixture("doordash") });
  assert.equal(await callback(mine.back, mine.cookie), "connected");
  const history = await until("the first scan", async () => {
    const v = await view();
    return v.sources.inboxes[0].state === "live" && v;
  });
  assert.deepEqual(history.items.map((i) => [i.merchant, i.status, i.source]), [["DoorDash", "history", "inbox"]]);
  assert.deepEqual([history.year.purchases, history.year.totalUsd, history.year.merchants[0].merchant], [1, 61.26, "DoorDash"]);
  await wait(9000); // two ticks
  assert.equal(await usdc(), start0, "a receipt from before the connect never buys");
  assert.equal((await user.deliver(await fixture("doordash"))).status, "duplicate", "forwarding a history receipt buys nothing either");
  console.log("\n[inbox history]", JSON.stringify(history.year));

  // the samples are years old, so the connection is dated before them to stand for a purchase made after connecting
  const file = DATA + "/state.json";
  assert.ok(!readFileSync(file, "utf8").includes("refresh-e2e"), "the refresh token is stored encrypted");
  const saved = JSON.parse(readFileSync(file, "utf8"));
  saved.users[user.address.toLowerCase()].linked.gmail.connectedAt = Date.parse("2000-01-01");
  writeFileSync(file, JSON.stringify(saved));
  const apple = await fixture("apple");
  const tampered = Buffer.from(apple.toString("latin1").replace("CHF=A03.00", "CHF=A09.00"), "latin1");
  assert.notDeepEqual(tampered, apple);
  mailbox.push({ id: "02", raw: tampered }, { id: "03", raw: apple });
  const bought = await until("the inbox buy", async () => {
    const v = await view();
    return v.items.some((i) => i.merchant === "Apple" && i.status === "bought") && v.sources.inboxes[0].scanned === 3 && v;
  });
  assert.ok((await ui("AAPLc", user.address)) > 0n);
  assert.equal(start0 - (await usdc()), 1_000_000n, "one purchase, one USDC; the tampered copy bought nothing");
  assert.equal(bought.items.filter((i) => i.merchant === "Apple").length, 1);
  for (const secret of ["refresh-e2e", "ca_e2e", env.COMPOSIO_API_KEY]) assert.ok(!JSON.stringify(bought).includes(secret), "no grant or key in a response");
  console.log("[inbox live]", JSON.stringify(bought.items.find((i) => i.merchant === "Apple")));

  const gone = await fetch(APP + "/api/inbox?provider=gmail&account=" + user.address, { method: "DELETE", headers: { "x-session": user.session } });
  assert.equal(gone.status, 200);
  assert.equal((await gone.json()).user.sources.inboxes.length, 0);
  assert.equal(ended - endedBefore, 1, "disconnect ends the grant");
  const brands = (await (await fetch(APP + "/api/brands")).json()).brands;
  assert.ok(brands.length > 40 && brands.every((b) => b.buyable && b.parent && b.domains.length));
  console.log("[inbox via " + (viaGoogle ? "Google" : "Composio") + "] disconnected;", brands.length, "brands on /api/brands");
}

// building into a second directory makes Next add it to these two files
const touched = ["tsconfig.json", "next-env.d.ts"].map((f) => [web + f, readFileSync(web + f)]);

const children = [];
const start = (cmd, args, env, log) => {
  const out = openSync(log, "w");
  const child = spawn(cmd, args, { cwd: web, env, stdio: ["ignore", out, out] });
  children.push(child);
  return child;
};
const wait = (ms) => new Promise((f) => setTimeout(f, ms));
const until = async (what, probe, seconds = 120) => {
  for (let i = 0; i < seconds; i++) {
    const got = await probe().catch(() => null);
    if (got) return got;
    await wait(1000);
  }
  throw new Error("timed out waiting for " + what);
};
const busy = (port) => new Promise((f) => connect(port, "127.0.0.1").once("connect", function () { this.end(); f(true); }).once("error", () => f(false)));

try {
  for (const port of [8555, 3105, MAIL]) assert.ok(!(await busy(port)), "port " + port + " is already taken");
  rmSync(DATA, { recursive: true, force: true });
  mail.listen(MAIL, "127.0.0.1");
  start(process.env.ANVIL_BIN ?? "anvil", ["--fork-url", process.env.FORK_URL ?? "https://mainnet.base.org", "--port", "8555"], process.env, "/tmp/r2s-anvil.log");
  const chain = createPublicClient({ chain: base, transport: http(RPC) });
  await until("anvil", () => chain.getBlockNumber());
  const anvil = (method, params) => chain.request({ method, params });

  const agentKey = generatePrivateKey();
  const agent = privateKeyToAccount(agentKey);
  await anvil("anvil_setBalance", [agent.address, "0xde0b6b3a7640000"]);
  const env = {
    ...process.env,
    AGENT_PRIVATE_KEY: agentKey,
    SESSION_SECRET: generatePrivateKey(),
    NEXT_PUBLIC_RPC_URL: RPC,
    NEXT_PUBLIC_BUYER_ADDRESS: getContractAddress({ from: agent.address, nonce: BigInt(await chain.getTransactionCount({ address: agent.address })) }),
    ALLOW_UNKNOWN_COUNTRY: "1",
    INBOUND_DOMAIN: process.env.INBOUND_DOMAIN ?? "inbound.localhost",
    RESEND_API_KEY: overSmtp ? process.env.RESEND_API_KEY : "", // only pull the hosted inbox when testing real SMTP
    R2S_DATA_DIR: DATA,
    R2S_TICK_MS: "3000",
    R2S_CONFIRMATIONS: "0",
    R2S_LOOKBACK_BLOCKS: "3", // only the fork's own blocks
    R2S_MAX_AGE_DAYS: "100000", // the sample emails are real, so they are not new
    R2S_INBOX_MAX_AGE_DAYS: "100000",
    R2S_INBOX_SYNC_MS: "4000",
    R2S_GOOGLE_BASE: "http://127.0.0.1:" + MAIL,
    R2S_COMPOSIO_BASE: "http://127.0.0.1:" + MAIL,
    R2S_GMAIL_PROVIDER: viaGoogle ? "" : "composio", // unset must mean our own client
    COMPOSIO_API_KEY: "e2e-composio-key",
    COMPOSIO_GMAIL_AUTH_CONFIG: "ac_e2e",
    GOOGLE_CLIENT_ID: "e2e-client",
    GOOGLE_CLIENT_SECRET: "e2e-secret",
    R2S_TOKEN_KEY: randomBytes(32).toString("hex"),
    NEXT_DIST_DIR: ".next-e2e",
  };
  execFileSync("node", ["scripts/deploy.mjs"], { cwd: web, env, stdio: ["ignore", "ignore", "inherit"] });
  execFileSync("npx", ["next", "build"], { cwd: web, env, stdio: ["ignore", openSync("/tmp/r2s-build.log", "w"), "inherit"] });
  start("npx", ["next", "start", "-p", "3105"], env, "/tmp/r2s-app.log");
  await until("the app", () => fetch(APP));

  // the agent wallet starts with 20 USDC from a large holder, as a funded mainnet agent would
  const wallet = createWalletClient({ chain: base, transport: http(RPC) });
  await anvil("anvil_impersonateAccount", [WHALE]);
  await anvil("anvil_setBalance", [WHALE, "0xde0b6b3a7640000"]);
  await chain.waitForTransactionReceipt({ hash: await wallet.writeContract({ account: WHALE, address: USDC, abi: erc20, functionName: "transfer", args: [agent.address, 40_000_000n] }) });

  const userKey = generatePrivateKey();
  await anvil("anvil_setBalance", [privateKeyToAccount(userKey).address, "0xde0b6b3a7640000"]); // gas for the user's own transactions
  const user = await onboard({
    chain, transport: http(RPC), agent, userKey, eoa, app: APP, spender: env.NEXT_PUBLIC_BUYER_ADDRESS,
    fund: 20_000_000n, settings: { mode: "flat", flat: 1, threshold: 2 },
  });
  const us = await user.api("POST", { settings: {} }, { "x-vercel-ip-country": "US" });
  assert.equal(us.code, 451, "US request must be blocked");
  console.log("US request: 451", us.body.error);

  const items = async () => (await user.api("GET")).body.user.items;
  const tokens = (await (await fetch("https://api.coinbase.com/v1/tokenized-stocks?page_size=500")).json()).tokens;
  const ui = (symbol, holder = user.address) => chain.readContract({ address: tokens.find((t) => t.symbol === symbol).contract_address, abi: parseAbi(["function balanceOfUI(address) view returns (uint256)"]), functionName: "balanceOfUI", args: [holder] });
  const usdc = () => user.usdcOf(user.address);
  const start0 = await usdc();

  // 1. a real Apple invoice arrives: 1 USDC is set aside, the AAPL bucket is not full yet
  const apple = await fixture("apple");
  if (overSmtp) {
    await smtpSend(apple, user.email);
    console.log("\n[apple] sent over SMTP to", user.email);
    await until("the hosted inbox", async () => (await items()).find((i) => i.merchant === "Apple"), 180);
    console.log("[apple]", JSON.stringify((await items()).find((i) => i.merchant === "Apple")));
  } else console.log("\n[apple]", JSON.stringify(await user.deliver(apple)));
  let [first] = await items();
  assert.equal(first.status, "pending");
  assert.equal(await usdc(), start0, "nothing is spent below the threshold");

  // 2. the user pays a shop from their own wallet; the app lists that address, the user names it once
  await user.pay(SHOP, 1_000_000n);
  const listed = await user.api("GET", null, {}, "&payments");
  assert.deepEqual(listed.body.payments?.map((p) => [p.address.toLowerCase(), p.usdc]), [[SHOP, 1]], JSON.stringify(listed.body));
  console.log("\n[recent payments]", JSON.stringify(listed.body.payments));
  await wait(7000); // two ticks: the cursor passes the payment made before the address had a name
  const named = await user.api("POST", { payee: { address: SHOP, merchant: "Apple" } });
  assert.equal(named.code, 200, JSON.stringify(named.body));
  const before = await ui("AAPLc");
  // the next payment counts: the bucket fills and AAPL is bought
  await user.pay(SHOP, 3_000_000n);
  const bought = await until("the AAPL buy", async () => {
    const all = await items();
    return all.filter((i) => i.symbol === "AAPLc" && i.status === "bought").length === 2 && all;
  });
  const after = await ui("AAPLc");
  assert.ok(after > before, "balanceOfUI must increase");
  assert.equal(start0 - (await usdc()), 6_000_000n, "4 USDC to the shop and 2 USDC into AAPL");
  const tx = bought.find((i) => i.symbol === "AAPLc").tx;
  console.log("[wallet] paid the shop 3 USDC; balanceOfUI(AAPLc)", before, "->", after, "tx", tx);

  // 3. the same email again buys nothing
  const spent = await usdc();
  const again = await user.deliver(apple);
  assert.equal(again.status, "duplicate", JSON.stringify(again));
  console.log("\n[apple again]", JSON.stringify(again));

  // 4. a tampered body and a forged sender fail verification
  const swap = (raw, from, to) => {
    const text = raw.toString("latin1");
    assert.ok(text.includes(from), from);
    return Buffer.from(text.replace(from, to), "latin1");
  };
  for (const [label, raw] of [["tampered total", swap(apple, "CHF=A03.00", "CHF=A09.00")], ["forged From", swap(apple, "<no_reply@email.apple.com>", "<info@account.netflix.com>")]]) {
    const r = await user.deliver(raw);
    assert.equal(r.status, "rejected", label + " " + JSON.stringify(r));
    console.log("[" + label + "]", JSON.stringify(r));
  }
  await wait(7000); // two ticks
  assert.equal(await usdc(), spent, "replay, tamper and forgery spend nothing");
  assert.equal(await ui("AAPLc"), after);

  // 5. two more real merchants, one of them through Google's ARC seal; lowering the threshold fills their buckets
  console.log("\n[doordash]", JSON.stringify(await user.deliver(await fixture("doordash"))));
  console.log("[aws, ARC]", JSON.stringify(await user.deliver(await fixture("aws"))));
  const beforeRest = await usdc();
  await user.api("POST", { settings: { mode: "flat", flat: 1, threshold: 1 } });
  const settled = await until("the other buckets", async () => {
    const all = await items();
    return all.filter((i) => ["DASHc", "AMZNc"].includes(i.symbol) && i.status !== "skipped").every((i) => i.status === "bought" || i.note) && all;
  });
  let expected = 0n;
  for (const symbol of ["DASHc", "AMZNc"]) {
    const item = settled.find((i) => i.symbol === symbol && i.units);
    if (item.status === "bought") {
      assert.ok((await ui(symbol)) > 0n);
      expected += BigInt(item.units);
    }
    console.log("[" + symbol + "]", item.status, "balanceOfUI", await ui(symbol), item.tx ?? item.note);
  }
  assert.equal(beforeRest - (await usdc()), expected, "only completed buys spend");

  if (eoa) {
    const left = await chain.readContract({ address: env.NEXT_PUBLIC_BUYER_ADDRESS, abi: limitAbi, functionName: "spendable", args: [user.address] });
    assert.equal(left, 10_000_000n - (start0 - (await usdc()) - 4_000_000n), "every buy counts against the weekly limit");
    console.log("[weekly limit] left this week", Number(left) / 1e6, "of 10 USDC");
  }

  const card = await (await fetch(APP + "/c/" + tx)).text();
  console.log("\nshare card:", card.match(/<title>(.*?)<\/title>/)[1]);
  // the image address is whatever the page advertises; route groups add a suffix to it
  const image = new URL(card.match(/property="og:image" content="([^"]+)"/)[1].replaceAll("&amp;", "&"));
  const png = await fetch(APP + image.pathname + image.search);
  assert.equal(png.headers.get("content-type"), "image/png");

  console.log("\nactivity feed:");
  for (const i of (await items()).reverse()) console.log(" ", i.merchant, "(" + (i.proof ?? i.source) + ")", i.total ?? "", i.currency ?? "", "->", i.status, i.symbol ?? "", i.shares?.toFixed(6) ?? "", i.tx ? i.tx.slice(0, 18) + "…" : (i.note ?? ""));
  await inboxJourney({ chain, agent, env, anvil, ui });

  console.log("\nE2E PASS");
} finally {
  for (const c of children) c.kill();
  mail.close();
  for (const [f, body] of touched) writeFileSync(f, body);
}
process.exit(0);
