// What each user's purchases are owed in stock. Pure functions over the user's item list.
export const MAX_BUY = 5_000_000n; // mirrors ReceiptBuyer.MAX_USDC
export const MIN_BUY = 100_000n;
export const WEEK = 7 * 86_400_000;
export const DEFAULT_SETTINGS = { mode: "flat", flat: 1, pct: 10, cap: 5, threshold: 1 };

const clamp = (n, lo, hi, fallback) => (Number.isFinite(Number(n)) ? Math.min(Math.max(Number(n), lo), hi) : fallback);
export const cleanSettings = (s = {}) => ({
  mode: s.mode === "pct" ? "pct" : "flat",
  flat: clamp(s.flat, 0.1, 5, DEFAULT_SETTINGS.flat),
  pct: clamp(s.pct, 1, 100, DEFAULT_SETTINGS.pct),
  cap: clamp(s.cap, 0.1, 5, DEFAULT_SETTINGS.cap),
  threshold: clamp(s.threshold, 0.1, 5, DEFAULT_SETTINGS.threshold),
});

// USDC base units this purchase sets aside: a flat amount (never more than the purchase) or a capped share.
export function allocation(usd, settings) {
  const want = settings.mode === "pct" ? Math.min((usd * settings.pct) / 100, settings.cap) : Math.min(settings.flat, usd);
  const units = BigInt(Math.round(Math.max(want, 0) * 1e6));
  return units > MAX_BUY ? MAX_BUY : units;
}

export const known = (user, key) => user.refunded.includes(key) || user.items.some((i) => i.key === key);

// A receipt read from a mailbox that was sent before the mailbox was connected is history: it shows what the user
// paid and never sets aside USDC.
export const arrival = (sent, connectedAt) => (sent >= connectedAt ? "live" : "history");

const YEAR = 365 * 86_400_000;
// What the user paid each company in the last 12 months, from merchant signed receipts only.
export function yearOf(items, now = Date.now()) {
  const by = new Map();
  let since = now;
  for (const i of items) {
    const at = i.sent ?? i.at;
    const usd = i.usd ?? (i.currency === "USD" ? i.total : undefined);
    if ((i.source !== "email" && i.source !== "inbox") || !["history", "pending", "bought"].includes(i.status) || !(usd > 0) || !(now - at < YEAR)) continue;
    const m = by.get(i.merchant) ?? { merchant: i.merchant, symbol: i.symbol, count: 0, totalUsd: 0, lastAt: 0 };
    by.set(i.merchant, { ...m, count: m.count + 1, totalUsd: m.totalUsd + usd, lastAt: Math.max(m.lastAt, at) });
    since = Math.min(since, at);
  }
  const cents = (n) => Math.round(n * 100) / 100;
  const merchants = [...by.values()].map((m) => ({ ...m, totalUsd: cents(m.totalUsd) })).sort((a, b) => b.totalUsd - a.totalUsd);
  return { since, totalUsd: cents(merchants.reduce((s, m) => s + m.totalUsd, 0)), purchases: merchants.reduce((s, m) => s + m.count, 0), merchants };
}

// false when this purchase already counted, or was refunded before its receipt arrived
export function add(user, item) {
  if (known(user, item.key)) return false;
  user.items.push(item);
  return true;
}

// A refund cancels what has not bought yet; what already bought stays and is marked.
export function refund(user, key) {
  if (!user.refunded.includes(key)) user.refunded.push(key);
  const hit = user.items.filter((i) => i.key === key && ["pending", "bought", "history"].includes(i.status));
  for (const i of hit) i.status = i.status === "pending" ? "cancelled" : "refunded";
  return hit.length;
}

// One buy per stock: the pending items of a ticker once they reach the threshold, or a week has passed.
export function due(user, now = Date.now()) {
  const buckets = new Map();
  for (const i of user.items) if (i.status === "pending") buckets.set(i.symbol, [...(buckets.get(i.symbol) ?? []), i]);
  const out = [];
  for (const [symbol, items] of buckets) {
    const sum = items.reduce((s, i) => s + BigInt(i.units), 0n);
    const old = items.some((i) => now - i.at >= WEEK);
    if (!(sum >= BigInt(Math.round(user.settings.threshold * 1e6)) || old) || sum < MIN_BUY) continue;
    const batch = [];
    let units = 0n;
    for (const i of items) {
      if (units + BigInt(i.units) > MAX_BUY) break;
      batch.push(i);
      units += BigInt(i.units);
    }
    out.push({ symbol, items: batch, units });
  }
  return out;
}
