import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { blocked, countryOf } from "../src/lib/geo.mjs";
import { check, issue } from "../src/lib/session.mjs";
import { findToken, overpriced, unitPrice } from "../src/lib/market.mjs";
import { quote } from "../src/lib/route.mjs";
import { parseReceipt, receiptId } from "../src/lib/receipt.mjs";
import { add, allocation, cleanSettings, due, refund, WEEK } from "../src/lib/ledger.mjs";

const LIST = [
  { symbol: "SBUXc", name: "Starbucks Corporation" },
  { symbol: "MCDc", name: "McDonald's Corporation" },
  { symbol: "KOc", name: "The Coca-Cola Company" },
  { symbol: "AMZNc", name: "Amazon.com Inc." },
];

test("US and territories are blocked, unknown country blocks in production", () => {
  for (const c of ["US", "us", "PR", "GU"]) assert.equal(blocked(c, {}), true, c);
  assert.equal(blocked("IN", { NODE_ENV: "production" }), false);
  assert.equal(blocked(null, { NODE_ENV: "production" }), true);
  assert.equal(blocked(null, { NODE_ENV: "development" }), false);
});

test("on Railway the country comes from X-Real-IP, never from a client-sent geo header", async () => {
  const env = { RAILWAY_ENVIRONMENT_NAME: "production", NODE_ENV: "production" };
  const fetcher = async () => ({ ok: true, json: async () => ({ country: "US" }) });
  const spoof = new Headers({ "x-vercel-ip-country": "IN", "x-real-ip": "8.8.8.8" });
  assert.equal(await countryOf(spoof, env, fetcher), "US");
  assert.equal(blocked(await countryOf(new Headers({ "x-vercel-ip-country": "IN" }), env, fetcher), env), true);
  assert.equal(await countryOf(spoof, {}, fetcher), "IN");
});

test("behind our edge the country is trusted only with the shared secret", async () => {
  const env = { RAILWAY_ENVIRONMENT_NAME: "production", NODE_ENV: "production", EDGE_SECRET: "s3cret" };
  const fetcher = async () => ({ ok: true, json: async () => ({ country: "US" }) });
  const edge = (secret, country) => new Headers({ "x-edge-secret": secret, "x-edge-country": country, "x-real-ip": "8.8.4.4" });
  assert.equal(await countryOf(edge("s3cret", "IN"), env, fetcher), "IN");
  assert.equal(await countryOf(edge("wrong", "IN"), env, fetcher), "US");
  assert.equal(blocked(await countryOf(edge("s3cret", ""), env, fetcher), env), true);
});

test("ticker and company name must both match the official list", () => {
  assert.equal(findToken(LIST, "SBUX", "Starbucks").symbol, "SBUXc");
  assert.equal(findToken(LIST, "MCD", "McDonald’s Corp").symbol, "MCDc");
  assert.equal(findToken(LIST, "AMZN", "Amazon").symbol, "AMZNc");
  assert.equal(findToken(LIST, "KO", "Coca-Cola").symbol, "KOc");
  assert.equal(findToken(LIST, "KO", "Kohl's"), null); // right ticker, wrong company
  assert.equal(findToken(LIST, "ITX", "Inditex"), null); // not tokenized
  assert.equal(findToken(LIST, "", ""), null);
});

const user = (settings = {}) => ({ settings: cleanSettings(settings), items: [], refunded: [] });
const item = (key, units, symbol = "NFLXc", at = 1_000) => ({ key, units: String(units), symbol, at, status: "pending" });

test("a purchase sets aside a flat dollar or a capped share, never above 5 USDC", () => {
  const flat = cleanSettings();
  assert.equal(allocation(15.49, flat), 1_000_000n);
  assert.equal(allocation(0.6, flat), 600_000n); // never more than the purchase
  assert.equal(allocation(80, cleanSettings({ mode: "pct", pct: 10, cap: 3 })), 3_000_000n);
  assert.equal(allocation(6, cleanSettings({ mode: "pct", pct: 10 })), 600_000n);
  assert.equal(allocation(900, cleanSettings({ mode: "flat", flat: 500 })), 5_000_000n);
  assert.equal(cleanSettings({ threshold: 999 }).threshold, 5);
});

test("one purchase counts once, and a bucket buys when it reaches the threshold", () => {
  const u = user({ threshold: 2 });
  assert.equal(add(u, item("a", 1_000_000)), true);
  assert.equal(add(u, item("a", 1_000_000)), false);
  assert.deepEqual(due(u, 2_000), []);
  add(u, item("b", 1_000_000));
  add(u, item("c", 400_000, "AAPLc"));
  const [only, ...rest] = due(u, 2_000);
  assert.equal(rest.length, 0);
  assert.equal(only.symbol, "NFLXc");
  assert.equal(only.units, 2_000_000n);
});

test("a week-old bucket buys below the threshold, and one buy never passes 5 USDC", () => {
  const u = user();
  add(u, item("a", 400_000, "AAPLc"));
  assert.equal(due(user({ threshold: 2 }), WEEK * 2).length, 0);
  u.settings.threshold = 2;
  assert.equal(due(u, 2_000).length, 0);
  assert.equal(due(u, 1_000 + WEEK)[0].units, 400_000n);
  const big = user();
  for (const k of ["a", "b", "c"]) add(big, item(k, 3_000_000));
  assert.equal(due(big, 2_000)[0].items.length, 1);
});

test("a refund releases a pending allocation, marks a bought one and blocks a late receipt", () => {
  const u = user();
  add(u, item("pending", 1_000_000));
  add(u, { ...item("done", 1_000_000), status: "bought" });
  assert.equal(refund(u, "pending"), 1);
  assert.equal(refund(u, "done"), 1);
  assert.deepEqual(u.items.map((i) => i.status), ["cancelled", "refunded"]);
  refund(u, "not-arrived-yet");
  assert.equal(add(u, item("not-arrived-yet", 1_000_000)), false);
});

test("US visitors are refused everywhere except the mail delivery endpoint", async () => {
  const source = readFileSync(new URL("../src/proxy.ts", import.meta.url), "utf8");
  const matcher = new RegExp("^" + source.match(/matcher: \["(.*?)"\]/)[1] + "$");
  for (const path of ["/", "/api/user", "/api/session", "/api/receipt", "/c/0x1"]) assert.equal(matcher.test(path), true, path);
  assert.equal(matcher.test("/api/inbound"), false);
});

test("a re-photographed receipt keeps its id; another purchase gets a new one", () => {
  const r = { ticker: "MCD", total: 28.5, currency: "CNY", date: "2016-07-17 12:01", reference: "0042" };
  const id = receiptId(r, { image: "data:one" });
  assert.equal(receiptId({ ...r }, { image: "data:two" }), id);
  assert.equal(receiptId({ ...r, reference: "Order: 9", date: "2016-07-17 12:01:55" }, {}), id); // readers differ here
  assert.notEqual(receiptId({ ...r, date: "2016-07-17 12:02" }, { image: "data:one" }), id);
  const bare = { ...r, date: "", reference: "" };
  assert.notEqual(receiptId(bare, { text: "a" }), receiptId(bare, { text: "b" }));
});

test("model output is validated before anything is bought", () => {
  const ok = parseReceipt('```json\n{"is_receipt":true,"merchant":"Starbucks","item":"a latte<script>","total":"5.45","currency":"usd","ticker":"SBUX","company":"Starbucks"}\n```');
  assert.equal(ok.total, 5.45);
  assert.equal(ok.currency, "USD");
  assert.equal(ok.item, "a lattescript");
  assert.throws(() => parseReceipt('{"is_receipt":false,"merchant":"x","total":5}'));
  assert.throws(() => parseReceipt('{"is_receipt":true,"merchant":"x","total":0}'));
});

test("session token is bound to the account and expires", () => {
  const t = issue("s3cret", "0xAbC", 2000);
  assert.equal(check("s3cret", t, "0xabc", 1000), true);
  assert.equal(check("s3cret", t, "0xdef", 1000), false);
  assert.equal(check("s3cret", t, "0xabc", 3000), false);
  assert.equal(check("other", t, "0xabc", 1000), false);
  assert.equal(check("s3cret", t.replace("2000", "9000"), "0xabc", 1000), false);
});

test("unit price", () => assert.equal(unitPrice(5_000_000n, 2_000_000n, 8), 250));

test("never pays more than 3% over the share, and not at all without a reference", () => {
  assert.equal(overpriced(283, 283.3), null);
  assert.equal(overpriced(100, 110), null); // cheaper than the share is fine
  assert.match(overpriced(112.4, 104.19), /7\.9% more/);
  assert.match(overpriced(1798967, 104.19), /more than the share/);
  assert.match(overpriced(50, null), /no independent share price/);
});

// the response KyberSwap returned for SBUXc after the US close on 2026-12-10: $2.48 for 138 raw units, valued at 0
test("a route that loses its value is no route", async (t) => {
  const reply = (out) => ({ code: 0, data: { routerAddress: "0x6131B5fae19EA4f9D964eAc0408E4408b66337b5", routeSummary: { amountOut: "138", amountInUsd: "2.4846", amountOutUsd: out } } });
  t.mock.method(globalThis, "fetch", async () => ({ status: 200, json: async () => reply("0") }));
  assert.equal(await quote("0xb2", 2482575n), null);
  t.mock.method(globalThis, "fetch", async () => ({ status: 200, json: async () => reply("2.47") }));
  assert.equal((await quote("0xb2", 2482575n)).amountOut, 138n);
});
