import type { NextRequest } from "next/server";

// the address the browser used, which behind a proxy is not the one the server listens on
export function origin(req: NextRequest) {
  const host = req.headers.get("host") ?? req.nextUrl.host;
  return (host.startsWith("localhost") || host.startsWith("127.") ? "http://" : "https://") + host;
}
export const callbackUrl = (req: NextRequest) => origin(req) + "/api/inbox/callback";
