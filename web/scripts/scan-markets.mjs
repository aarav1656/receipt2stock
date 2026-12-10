// Buyable list: every Coinbase tokenized stock quoted for $5 and $500. Writes data/markets.json.
// Run: npm run scan
import { writeFileSync, mkdirSync } from "node:fs";
import { tokens, navFeeds, market } from "../src/lib/market.mjs";

const [list] = await Promise.all([tokens(), navFeeds()]);
const buyable = [];
const refused = [];
for (const [i, t] of list.entries()) {
  let m;
  for (let tries = 0; ; tries++) {
    try {
      m = await market(t, 5_000_000n); // NAV basis is checked live at buy time
      break;
    } catch (e) {
      if (tries === 4) throw new Error(t.symbol + ": " + e.message); // never write a list with silent holes
      await new Promise((f) => setTimeout(f, 5000 * (tries + 1)));
    }
  }
  if (m.reason) refused.push({ symbol: t.symbol, reason: m.reason });
  else buyable.push({ symbol: t.symbol, name: t.name, address: t.contract_address, decimals: t.decimals, priceUsd: m.price, impact500: m.impact, sources: [...new Set(m.quote.summary.route.flat().map((h) => h.exchange))] });
  process.stderr.write(`\r${i + 1}/${list.length} buyable ${buyable.length}`);
  await new Promise((f) => setTimeout(f, 250)); // KyberSwap public rate limit
}
mkdirSync(new URL("../data", import.meta.url), { recursive: true });
writeFileSync(new URL("../data/markets.json", import.meta.url), JSON.stringify({ at: new Date().toISOString(), scanned: list.length, buyable, refused }, null, 1));
console.log(`\n${buyable.length} of ${list.length} buyable`);
