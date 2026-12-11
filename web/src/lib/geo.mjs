// US persons may not trade these tokens: block the US and its territories. Fails closed when the country is unknown.
const US = new Set(["US", "PR", "GU", "VI", "AS", "MP", "UM"]);

// Where the country comes from: Vercel's geo header, or on Railway (no geo header) a lookup of the edge's X-Real-IP.
// Client-sent geo headers are ignored on Railway, where nothing overwrites them.
const seen = new Map();
export async function countryOf(headers, env = process.env, fetcher = fetch) {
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

// Pages a US visitor may read: the landing, the brand list, the privacy policy (Google reviews the OAuth app from the
// US) and shared cards. Nothing on them connects a wallet, an inbox or a buy; /start, the app and every other API stay closed.
const READ_ONLY = /^\/($|brands$|privacy$|icon\.svg$|opengraph-image[^/]*$|api\/brands$|c\/0x[0-9a-fA-F]{64}(\/opengraph-image[^/]*)?$)/;
export const exempt = (pathname) => READ_ONLY.test(pathname);

export function blocked(country, env = process.env) {
  if (country) return US.has(country.toUpperCase());
  return env.NODE_ENV === "production" && env.ALLOW_UNKNOWN_COUNTRY !== "1";
}
