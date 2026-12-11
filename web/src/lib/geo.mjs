// US persons may not trade these tokens: block the US and its territories. Fails closed when the country is unknown.
const US = new Set(["US", "PR", "GU", "VI", "AS", "MP", "UM"]);

// Where the country comes from: Vercel's geo header, or on Railway (no geo header) a lookup of the edge's X-Real-IP.
// Client-sent geo headers are ignored on Railway, where nothing overwrites them.
const seen = new Map();
export async function countryOf(headers, env = process.env, fetcher = fetch) {
  // receipts.darkbook.io arrives through our own Vercel edge (edge/middleware.js), which knows the visitor's country
  if (env.EDGE_SECRET && headers.get("x-edge-secret") === env.EDGE_SECRET) return headers.get("x-edge-country") || null;
  if (!env.RAILWAY_ENVIRONMENT_NAME) return headers.get("x-vercel-ip-country");
  const ip = headers.get("x-real-ip");
  if (!ip) return null;
  if (seen.has(ip)) return seen.get(ip);
  try {
    const res = await fetcher(`https://api.country.is/${encodeURIComponent(ip)}`, { signal: AbortSignal.timeout(2500) });
    const { country } = await res.json();
    if (!res.ok || !country) return null;
    if (seen.size >= 10_000) seen.clear();
    seen.set(ip, country);
    return country;
  } catch {
    return null; // unknown country: blocked() fails closed
  }
}

export function blocked(country, env = process.env) {
  if (country) return US.has(country.toUpperCase());
  return env.NODE_ENV === "production" && env.ALLOW_UNKNOWN_COUNTRY !== "1";
}
