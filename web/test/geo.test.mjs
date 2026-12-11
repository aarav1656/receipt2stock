// The US geofence as the proxy applies it: reading pages are open to the US, everything that acts is closed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server.js";
import { proxy, config } from "../src/proxy.ts";

const from = (country, path) => proxy(new NextRequest("https://app.test" + path, { headers: { "x-vercel-ip-country": country } }));
const covered = (path) => new RegExp("^" + config.matcher[0] + "$").test(path);
const passes = (res) => res.headers.get("x-middleware-next") === "1";

test("a US visitor reads the landing, brands, privacy policy and shared cards, and nothing that acts", async () => {
  const card = "/c/0x" + "ab".repeat(32);
  for (const path of ["/", "/brands", "/privacy", "/icon.svg", "/api/brands", "/opengraph-image", card, card + "/opengraph-image"]) assert.ok(passes(await from("US", path)), path);
  for (const path of ["/start", "/home", "/activity", "/year", "/subscriptions", "/settings", "/privacy-x", "/privacy/../start", "/brands/x", "/c/0x12", "/api/inbox", "/api/inbox/sync", "/api/user", "/api/session", "/api/receipt", "/api/brands/x"]) {
    const url = new URL("https://app.test" + path).pathname; // the server sees the resolved path
    assert.ok(covered(url), "the proxy runs on " + url);
    const res = await from("US", path);
    assert.equal(res.status, 451, path);
    assert.ok(!passes(res), path);
  }
});

test("a visitor from elsewhere passes", async () => {
  for (const path of ["/", "/start", "/privacy", "/api/inbox"]) assert.ok(passes(await from("DE", path)), path);
});
