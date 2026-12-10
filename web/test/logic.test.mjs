import { test } from "node:test";
import assert from "node:assert/strict";
import { blocked } from "../src/lib/geo.mjs";
import { check, issue } from "../src/lib/session.mjs";
import { findToken, overpriced, unitPrice } from "../src/lib/market.mjs";
import { quote } from "../src/lib/route.mjs";
import { buyAmount, parseReceipt, receiptId } from "../src/lib/receipt.mjs";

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

test("ticker and company name must both match the official list", () => {
  assert.equal(findToken(LIST, "SBUX", "Starbucks").symbol, "SBUXc");
  assert.equal(findToken(LIST, "MCD", "McDonald’s Corp").symbol, "MCDc");
  assert.equal(findToken(LIST, "AMZN", "Amazon").symbol, "AMZNc");
  assert.equal(findToken(LIST, "KO", "Coca-Cola").symbol, "KOc");
  assert.equal(findToken(LIST, "KO", "Kohl's"), null); // right ticker, wrong company
  assert.equal(findToken(LIST, "ITX", "Inditex"), null); // not tokenized
  assert.equal(findToken(LIST, "", ""), null);
});

test("amount is the chosen share, never above the user cap or 5 USDC", () => {
  assert.equal(buyAmount(6, 10, 5), 600_000n);
  assert.equal(buyAmount(80, 10, 3), 3_000_000n);
  assert.equal(buyAmount(900, 50, 1000), 5_000_000n);
  assert.equal(buyAmount(6, -5, 5), 0n);
  assert.equal(buyAmount(6, 500, 100), 5_000_000n);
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
