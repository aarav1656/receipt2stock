import { NextResponse, type NextRequest } from "next/server";
import { ingestMail } from "@/lib/engine";
import { MAX_BYTES } from "@/lib/mail.mjs";

export const maxDuration = 120;

// ponytail: per-instance memory limit; the whole app is one instance
const hits = new Map<string, number[]>();
function limited(to: string) {
  const now = Date.now();
  if (hits.size > 10_000) hits.clear();
  const recent = (hits.get(to) ?? []).filter((t) => now - t < 60_000);
  hits.set(to, [...recent, now]);
  return recent.length >= 30;
}

const bad = (error: string, status: number) => NextResponse.json({ error }, { status });

// Any mail server delivers here: the raw RFC 822 message as the body, the address it was sent to in ?to=.
// Like SMTP it is open: what a message can do is decided by its DKIM signature and the secret address.
export async function POST(req: NextRequest) {
  const to = req.nextUrl.searchParams.get("to") ?? req.headers.get("x-rcpt-to") ?? "";
  if (!to) return bad("say who the message is for with ?to=", 400);
  if (limited(to)) return bad("too many messages for this address", 429);
  if (Number(req.headers.get("content-length")) > MAX_BYTES) return bad("message too large", 413);
  const raw = Buffer.from(await req.arrayBuffer());
  if (!raw.length || raw.length > MAX_BYTES) return bad("send the raw message", raw.length ? 413 : 400);
  try {
    return NextResponse.json(await ingestMail(raw, [to]));
  } catch (e) {
    console.error(e);
    return bad("could not process the message, send it again", 502);
  }
}
