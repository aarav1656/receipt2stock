import { test } from "node:test";
import assert from "node:assert/strict";
import { recipients } from "../src/lib/hostinger.mjs";

test("the envelope recipient names the user even when a forwarder keeps the original To", () => {
  const raw = Buffer.from("Delivered-To: receipts@darkbook.io\r\nReceived: from x by y\r\n\tfor <rabc@darkbook.io>; Fri\r\nTo: me@gmail.com\r\n\r\nfor <rbody@darkbook.io>");
  assert.deepEqual(recipients(raw, ["me@gmail.com"], "darkbook.io"), ["rabc@darkbook.io"]);
  assert.deepEqual(recipients(Buffer.from("To: x\r\n\r\n"), ["rdef@darkbook.io", "a@evildarkbook.io"], "darkbook.io"), ["rdef@darkbook.io"]);
});
