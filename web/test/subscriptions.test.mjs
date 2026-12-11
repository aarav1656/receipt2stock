import { test } from "node:test";
import assert from "node:assert/strict";
import { planOf, subscriptions } from "../src/lib/subscriptions.mjs";

test("a plan counts when the receipt bills it, not when it is advertised or in a footer", () => {
  assert.deepEqual(planOf("Apple", "Your invoice from Apple.", "iCloud+ with 200GB of storage\nMonthly\nCHF 3.00"), { plan: "iCloud+", yearly: false });
  assert.deepEqual(planOf("Uber", "Your Uber One membership receipt", "Total $9.99"), { plan: "Uber One", yearly: false });
  assert.deepEqual(planOf("Amazon", "Payment receipt", "Prime membership, annual\n$139.00"), { plan: "Amazon Prime", yearly: true });
  assert.equal(planOf("Uber", "Your Tuesday trip", "Total $14.20\nJoin Uber One and save $9.99 a month"), null);
  assert.equal(planOf("Apple", "Your invoice from Apple.", "TOTAL CHF 3.00\nGet help with subscriptions and purchases."), null);
  assert.equal(planOf("DoorDash", "Order Confirmation", "Netflix gift card $15.00"), null);
});

test("subscriptions come from verified receipt mail: a named plan, or the same total a month apart", () => {
  const at = (day) => Date.UTC(2026, 9, day);
  const item = (over) => ({ source: "email", status: "bought", merchant: "Netflix", symbol: "NFLXc", total: 15.49, currency: "USD", units: "1000000", at: at(1), sent: at(1), ...over });
  const ride = { merchant: "Uber", symbol: "UBERc", total: 12 };
  assert.deepEqual(subscriptions([item({ plan: "Netflix" })]), [{ merchant: "Netflix", plan: "Netflix", symbol: "NFLXc", units: 1000000, count: 1 }]);
  assert.equal(subscriptions([item(ride)]).length, 0);
  assert.equal(subscriptions([item(ride), item({ ...ride, sent: at(31) })])[0].count, 2);
  assert.equal(subscriptions([item(ride), item({ ...ride, sent: at(8) })]).length, 0);
  assert.equal(subscriptions([item({ plan: "Netflix", status: "cancelled" }), item({ plan: "Netflix", source: "photo" }), item({ plan: "Netflix", source: "wallet" })]).length, 0);
  assert.equal(subscriptions([item({ plan: "Amazon Prime", yearly: true, units: "1200000" })])[0].units, 100000);
});
