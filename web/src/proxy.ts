import { NextResponse, type NextRequest } from "next/server";
import { blocked } from "./lib/geo.mjs";

// Next 16 name for middleware. Vercel sets x-vercel-ip-country on every request.
export function proxy(req: NextRequest) {
  if (!blocked(req.headers.get("x-vercel-ip-country"))) return NextResponse.next();
  if (req.nextUrl.pathname.startsWith("/api/")) return NextResponse.json({ error: "not available in your country" }, { status: 451 });
  return NextResponse.rewrite(new URL("/blocked", req.url), { status: 451 });
}

export const config = { matcher: ["/((?!_next/|favicon.ico).*)"] };
