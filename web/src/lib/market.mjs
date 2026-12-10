// Which tokenized stocks can actually be bought right now: listed by the Coinbase API and fillable with depth.
import { quote } from "./route.mjs";

export const API = "https://api.coinbase.com/v1/tokenized-stocks";
export const MAX_IMPACT = 0.02; // a $500 order must price within 2% of the small order
export const MAX_PREMIUM = 0.03; // never pay more than 3% over the share the token tracks

let cache = { at: 0, list: [] };

export async function tokens() {
  if (Date.now() - cache.at < 600_000) return cache.list;
  const list = [];
  let page = "";
  do {
    const r = await fetch(API + (page ? "?page_token=" + page : ""), { cache: "no-store" });
    if (!r.ok) throw new Error("token list " + r.status);
    const d = await r.json();
    list.push(...d.tokens);
    page = d.next_page_token;
  } while (page);
  cache = { at: Date.now(), list };
  return list;
}

export async function navFeeds() {
  const r = await fetch(API + "/nav-feeds", { cache: "no-store" });
  if (!r.ok) throw new Error("nav feeds " + r.status);
  return new Map((await r.json()).nav_feeds.map((f) => [f.contract_address.toLowerCase(), f.nav_feed_address]));
}

const words = (s) => s.toLowerCase().replace(/['’]s\b/g, "").replace(/\.com\b/g, "").split(/[^a-z0-9]+/).filter((w) => w && !["the", "inc", "corp", "co"].includes(w));

// The model proposes a ticker and a company name; both must agree with the official list.
export function findToken(list, ticker, company) {
  if (!ticker || !company) return null;
  const t = list.find((x) => x.symbol.toUpperCase() === ticker.toUpperCase() + "C");
  if (!t) return null;
  const official = new Set(words(t.name));
  return words(company).some((w) => official.has(w)) ? t : null;
}

export const unitPrice = (usdcIn, amountOut, decimals) => Number(usdcIn) / 1e6 / (Number(amountOut) / 10 ** decimals);

// Price of one token from a source the swap route cannot influence: Chainlink NAV where Base has a feed,
// otherwise the listed share's last market price times the token's share multiplier. null when neither answers.
export async function reference(token, nav) {
  if (nav) return nav;
  const share = token.symbol.slice(0, -1).replace(".", "-");
  const r = await fetch("https://query1.finance.yahoo.com/v8/finance/chart/" + share, { headers: { "user-agent": "Mozilla/5.0" }, cache: "no-store" }).catch(() => null);
  const last = r?.ok ? (await r.json()).chart?.result?.[0]?.meta?.regularMarketPrice : null;
  return last ? last * Number(token.multiplier) : null;
}

// why not to buy at this price, or null when it is fair
export function overpriced(price, ref) {
  if (!ref) return "no independent share price to check against right now";
  const premium = price / ref - 1;
  return premium > MAX_PREMIUM ? `onchain it costs ${(premium * 100).toFixed(1)}% more than the share it tracks` : null;
}

// { quote, price } when there is a market to fill the order, { reason } when not
export async function market(token, usdcIn) {
  const [small, large] = await Promise.all([quote(token.contract_address, usdcIn), quote(token.contract_address, 500_000_000n)]);
  if (!small || !large) return { reason: "no fair USDC market right now" };
  const price = unitPrice(usdcIn, small.amountOut, token.decimals);
  const impact = unitPrice(500_000_000n, large.amountOut, token.decimals) / price - 1;
  if (impact > MAX_IMPACT) return { reason: "USDC market too thin" };
  return { quote: small, price, impact };
}
