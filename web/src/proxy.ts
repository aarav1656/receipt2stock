import { NextResponse, type NextRequest } from "next/server.js"; // with the extension, so the test can load this file in plain Node
import { blocked, countryOf, exempt } from "./lib/geo.mjs";

// Next 16 name for middleware.
export async function proxy(req: NextRequest) {
  if (exempt(req.nextUrl.pathname) || !blocked(await countryOf(req.headers))) return NextResponse.next();
  if (req.nextUrl.pathname.startsWith("/api/")) return NextResponse.json({ error: "not available in your country" }, { status: 451 });
  return NextResponse.rewrite(new URL("/blocked", req.url), { status: 451 });
}

// /api/inbound is called by mail servers, wherever they run; its users passed this check when they signed up.
export const config = { matcher: ["/((?!_next/|favicon.ico|api/inbound).*)"] };
