// DKIM and ARC on real merchant mail. Keys are read from live DNS, as in production.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { arcPassDomains, classify, findAmount, orderNumber, parseNumber, readMail, Rejected } from "../src/lib/mail.mjs";
import { BRANDS, merchantFor } from "../src/lib/merchants.mjs";
import { fixture } from "../scripts/mail-fixtures.mjs";

const OLD = { maxAgeDays: 100_000 }; // the samples are real mail, so they are not new
const refused = (raw, why) => assert.rejects(readMail(raw, OLD), (e) => e instanceof Rejected && why.test(e.message), why.source);
const edit = (raw, from, to) => {
  const text = raw.toString("latin1");
  assert.ok(text.includes(from), "the fixture does not contain " + from);
  return Buffer.from(text.replace(from, to), "latin1");
};

test("a real Apple invoice verifies by DKIM and reads as AAPL, CHF 3.00", async () => {
  const mail = await readMail(await fixture("apple"), OLD);
  assert.equal(mail.via, "dkim");
  assert.equal(mail.domain, "email.apple.com");
  assert.equal(mail.symbol, "AAPLc");
  assert.equal(mail.kind, "receipt");
  assert.deepEqual(mail.amount, { total: 3, currency: "CHF" });
  assert.equal(mail.order, "MSHJJ9TTF1");
  assert.equal(mail.plan, undefined); // an app purchase, though its footer talks about subscriptions
});

test("a real DoorDash receipt verifies by DKIM and reads as DASH", async () => {
  const mail = await readMail(await fixture("doordash"), OLD);
  assert.equal(mail.via, "dkim");
  assert.equal(mail.symbol, "DASHc");
  assert.equal(mail.kind, "receipt");
  assert.deepEqual(mail.amount, { total: 61.26, currency: "USD" });
});

test("when the original signature no longer verifies, Google's ARC seal does", async () => {
  const mail = await readMail(await fixture("aws"), OLD);
  assert.equal(mail.via, "arc:google.com");
  assert.equal(mail.symbol, "AMZNc");
  assert.equal(mail.kind, "receipt");
  assert.deepEqual(mail.amount, { total: 545.35, currency: "EUR" });
});

test("a tampered body, DKIM or ARC, is refused", async () => {
  await refused(edit(await fixture("apple"), "CHF=A03.00", "CHF=A09.00"), /DKIM did not verify/);
  await refused(edit(await fixture("aws"), "545,35", "945,35"), /DKIM did not verify/);
});

test("a forged sender is refused", async () => {
  const apple = await fixture("apple");
  await refused(edit(apple, "<no_reply@email.apple.com>", "<info@account.netflix.com>"), /DKIM did not verify for netflix.com/);
  await refused(edit(apple, "\nFrom:", "\nFrom: Netflix <info@account.netflix.com>\nFrom:"), /duplicate from/);
  await refused(edit(apple, "<no_reply@email.apple.com>", "<no_reply@apple.com.evil.example>"), /not a merchant/);
});

test("unsigned mail buys nothing", async () => {
  const unsigned = "From: Netflix <info@account.netflix.com>\r\nSubject: Your receipt\r\nDate: " + new Date().toUTCString() + "\r\n\r\nTotal: $15.49\r\n";
  await refused(Buffer.from(unsigned), /DKIM did not verify/);
});

test("old mail is refused", async () => {
  await assert.rejects(readMail(await fixture("apple")), /older than 14 days/);
});

test("the same email again, with a new unsigned Message-ID or not, has the same key", async () => {
  const raw = await fixture("doordash"); // DoorDash does not sign Message-ID
  const a = await readMail(raw, OLD);
  const b = await readMail(edit(raw, "@geopod-ismtpd", "@replayed-ismtpd"), OLD);
  assert.equal(a.key, b.key);
});

test("only a pass recorded for the merchant's own domain counts in ARC results", () => {
  const aar = 'i=1; mx.google.com; dkim=pass header.i=@amazon.com header.s=x; dkim=fail header.i=@netflix.com; spf=pass smtp.mailfrom=a@uber.com; dkim=pass header.i="a; dkim=pass header.d=uber.com"@evil.example';
  assert.deepEqual(arcPassDomains(aar), ["amazon.com", "evil.example"]);
});

test("every brand maps to a stock that can be bought, and domains cannot be spoofed by suffix", () => {
  const buyable = new Set(JSON.parse(readFileSync(new URL("../data/markets.json", import.meta.url))).buyable.map((m) => m.symbol));
  assert.deepEqual(BRANDS.filter((b) => !buyable.has(b.symbol)).map((b) => b.name), []);
  assert.equal(merchantFor("billing@aws.amazon.com").name, "AWS");
  assert.equal(merchantFor("auto-confirm@amazon.co.uk").symbol, "AMZNc");
  for (const no of ["x@amazon.evil.com", "x@notuber.com", "seller@marketplace.amazon.com", "notifications@github.com", "someone@gmail.com", "x@google.com"]) assert.equal(merchantFor(no), null, no);
});

test("amounts, order numbers and mail types", () => {
  assert.deepEqual(findAmount("Subtotal €10,00\nTotal\n€ 12,99"), { total: 12.99, currency: "EUR" });
  assert.deepEqual(findAmount("Total charged\nDOP 395.00\nPayment method"), { total: 395, currency: "DOP" });
  assert.deepEqual(findAmount("Order Total: ₹1,23,456"), { total: 123456, currency: "INR" });
  assert.equal(findAmount("Plans from $7.99 a month"), null);
  assert.equal(parseNumber("1.234,56"), 1234.56);
  assert.equal(orderNumber("Order #112-7766554-1234567 confirmed", ""), "112-7766554-1234567");
  assert.equal(orderNumber("Your receipt", "We use your order number to help"), null);
  assert.equal(classify("Your Netflix receipt", "Total $15.49"), "receipt");
  assert.equal(classify("Your order has shipped", "Order total $15.49"), "other");
  assert.equal(classify("Get 50% off your next order", "Total $15.49"), "other");
  assert.equal(classify("Reset your password", ""), "other");
  assert.equal(classify("Your refund from Amazon", "Refund total $15.49"), "refund");
  assert.equal(classify("Your receipt", "Your order has been cancelled."), "refund");
});
