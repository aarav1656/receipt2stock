// Hostinger calls this when mail lands in the forwarding mailbox, which also wakes a sleeping server.
import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { pullMail } from "@/lib/engine";

export async function POST(req: NextRequest) {
  const secret = process.env.HOSTINGER_MAIL_WEBHOOK_SECRET;
  const sent = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from("Bearer " + secret);
  if (!secret || sent.length !== want.length || !timingSafeEqual(sent, want)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  pullMail().catch((e: Error) => console.error("mail pull", e.message));
  return NextResponse.json({ ok: true });
}
