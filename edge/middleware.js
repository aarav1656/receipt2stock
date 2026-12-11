// receipts.darkbook.io: a Vercel edge in front of the Railway app. Railway sees only this edge's IP,
// so the visitor's country travels in a header the app trusts when the shared secret matches.
import { rewrite } from "@vercel/functions";

const APP = "https://receipt2stock-production.up.railway.app";

export default function middleware(req) {
  const { pathname, search } = new URL(req.url);
  const headers = new Headers(req.headers);
  headers.set("x-edge-secret", process.env.EDGE_SECRET ?? "");
  headers.set("x-edge-country", req.headers.get("x-vercel-ip-country") ?? "");
  return rewrite(new URL(pathname + search, APP), { request: { headers } });
}
