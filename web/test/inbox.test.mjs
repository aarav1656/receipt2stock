// The pure parts of the inbox connect: what is searched, what counts as history, who a sign in belongs to.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mode, open, parseState, providers, queries, rawMessage, reader, readState, retryable, seal, senders, signState } from "../src/lib/inbox.mjs";
import { arrival, refund, yearOf } from "../src/lib/ledger.mjs";
import { BRANDS, merchantFor } from "../src/lib/merchants.mjs";

test("the search names only merchant senders, receipt words and the last 12 months", () => {
  const all = senders();
  for (const brand of BRANDS) assert.ok(all.some((s) => merchantFor(s.includes("@") ? s : "receipts@" + s)?.symbol === brand.symbol), brand.name + " is never searched");
  // every address searched is one a receipt is accepted from
  for (const s of all.filter((x) => x.includes("@"))) assert.ok(merchantFor(s), s);
  // a domain that carries other people's mail is never searched whole
  for (const domain of ["google.com", "github.com", "linkedin.com", "instagram.com"]) assert.ok(!all.includes(domain), domain);
  const q = queries();
  assert.ok(q.length > 1 && q.every((x) => x.length < 1000 && /^from:\{[^}]+\} subject:\{[^}]+\} newer_than:365d$/.test(x)));
  assert.equal(q.flatMap((x) => x.match(/^from:\{([^}]+)\}/)[1].split(" ")).length, all.length);
  assert.match(queries(1_700_000_000_000)[0], / after:1699996400$/);
});

test("a full minute quota is waited out, a refusal is not", async () => {
  const quota = { error: { code: 403, errors: [{ reason: "rateLimitExceeded" }] } };
  assert.ok(retryable(403, quota) && retryable(429, null) && retryable(503, null));
  assert.ok(!retryable(403, { error: { errors: [{ reason: "insufficientPermissions" }] } }) && !retryable(404, null));
  Object.assign(process.env, { R2S_RETRY_MS: "1", R2S_GOOGLE_BASE: "http://gmail.test", GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "x", R2S_TOKEN_KEY: "11".repeat(32), R2S_GMAIL_PROVIDER: "google" });
  const real = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (url) => {
    if (String(url).endsWith("/token")) return Response.json({ access_token: "a" });
    return ++calls < 4 ? Response.json(quota, { status: 403 }) : Response.json({ raw: "aGk" });
  };
  try {
    const get = await reader("0x1", { token: seal("refresh") });
    assert.equal(String(await rawMessage(get, "1")), "hi");
    assert.equal(calls, 4);
  } finally {
    globalThis.fetch = real;
    delete process.env.R2S_GOOGLE_BASE;
  }
});

test("a receipt sent before the connect is history, one sent after is live", () => {
  assert.equal(arrival(999, 1000), "history");
  assert.equal(arrival(1000, 1000), "live");
});

test("the year counts verified receipts of 12 months, once each, without cancelled or older ones", () => {
  const now = Date.parse("2026-12-11");
  const day = 86_400_000;
  const item = (merchant, status, ago, more = {}) => ({ key: merchant + ago + status, merchant, symbol: "X", status, source: "inbox", sent: now - ago * day, usd: 10, total: 10, currency: "USD", ...more });
  const y = yearOf([
    item("Uber", "history", 40), item("Uber", "bought", 3, { source: "email" }), item("Netflix", "pending", 20, { usd: 15.5 }),
    item("Apple", "history", 400), item("Apple", "refunded", 5), item("Uber", "cancelled", 5), item("Uber", "pending", 5, { source: "wallet" }),
  ], now);
  assert.deepEqual([y.totalUsd, y.purchases, y.since], [35.5, 3, now - 40 * day]);
  assert.deepEqual(y.merchants.map((m) => [m.merchant, m.count, m.totalUsd]), [["Uber", 2, 20], ["Netflix", 1, 15.5]]);
});

test("a refund takes a history receipt out of the year", () => {
  const user = { refunded: [], items: [{ key: "k", status: "history" }] };
  assert.equal(refund(user, "k"), 1);
  assert.equal(user.items[0].status, "refunded");
});

test("a sign in belongs to the wallet and the browser that started it", () => {
  const state = signState("secret", "0xAbC0000000000000000000000000000000000001", "nonce1", 2000);
  assert.equal(readState("secret", state, "nonce1", 1000), "0xabc0000000000000000000000000000000000001");
  for (const [s, cookie, now, secret] of [
    [state, "nonce2", 1000, "secret"], [state, undefined, 1000, "secret"], [state, "nonce1", 3000, "secret"], [state, "nonce1", 1000, "other"],
    [state.replace("0xabc", "0xdef"), "nonce1", 1000, "secret"],
  ]) assert.equal(readState(secret, s, cookie, now), null);
  assert.equal(parseState("secret", state.slice(0, -2), 1000), null);
});

test("the refresh token is sealed with the server key", () => {
  process.env.R2S_TOKEN_KEY = "11".repeat(32);
  const sealed = seal("1//refresh");
  assert.ok(!sealed.includes("refresh"));
  assert.equal(open(sealed), "1//refresh");
  const [iv, tag, body] = sealed.split(".");
  assert.throws(() => open([iv, tag, Buffer.from("tampered!!").toString("base64url")].join(".")));
  process.env.R2S_TOKEN_KEY = "22".repeat(32);
  assert.throws(() => open(sealed));
});

test("our own read only client is the default, and Composio takes an explicit switch", () => {
  delete process.env.R2S_GMAIL_PROVIDER;
  Object.assign(process.env, { SESSION_SECRET: "s", R2S_TOKEN_KEY: "11".repeat(32), COMPOSIO_API_KEY: "k", COMPOSIO_GMAIL_AUTH_CONFIG: "ac" });
  delete process.env.GOOGLE_CLIENT_ID;
  assert.equal(mode(), "google");
  assert.deepEqual(providers(), []); // Composio being configured does not turn it on
  Object.assign(process.env, { GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "x" });
  assert.deepEqual(providers(), ["gmail"]);
  process.env.R2S_GMAIL_PROVIDER = "composio";
  assert.equal(mode(), "composio");
});
