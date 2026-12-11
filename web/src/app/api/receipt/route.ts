// In-store fallback: a photo or pasted text of a receipt that never arrives by email.
import { NextResponse, type NextRequest } from "next/server";
import { active, addPurchase, flush, userOf } from "@/lib/engine";
import { findToken, tokens } from "@/lib/market.mjs";
import { extract, receiptId } from "@/lib/receipt.mjs";
import { check } from "@/lib/session.mjs";

export const maxDuration = 120;

// ponytail: per-instance memory limit; the whole app is one instance
const hits = new Map<string, number[]>();
function limited(ip: string) {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  hits.set(ip, [...recent, now]);
  return recent.length >= 10;
}

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function POST(req: NextRequest) {
  if (limited(req.headers.get("x-forwarded-for") ?? "local")) return bad("too many receipts, try again in a minute", 429);
  const body = (await req.json().catch(() => null)) as { image?: unknown; text?: unknown; account?: string } | null;
  if (!body) return bad("send a JSON body");
  const image = typeof body.image === "string" ? body.image : undefined;
  const text = typeof body.text === "string" ? body.text.trim() : undefined;
  if (image) {
    if (!/^data:image\/(jpeg|png|webp);base64,/.test(image) || image.length > 6_000_000) return bad("send a JPEG, PNG or WebP under 4 MB");
  } else if (!text || text.length > 8000) return bad("send a receipt image or its text");

  const secret = process.env.SESSION_SECRET;
  const account = typeof body.account === "string" ? body.account : "";
  if (!secret || !check(secret, req.headers.get("x-session"), account) || !active(userOf(account))) return bad("authorize the agent first", 401);

  try {
    const input = image ? { image } : { text };
    const receipt = await extract(input);
    const token = findToken(await tokens(), receipt.ticker, receipt.company);
    if (!token) return NextResponse.json({ status: "no-stock", merchant: receipt.merchant });
    const key = receiptId(receipt, input);
    const status = await addPurchase(account, {
      key, source: "photo", merchant: receipt.merchant, symbol: token.symbol, total: receipt.total, currency: receipt.currency, proof: "Receipt photo",
    });
    if (status === "added") await flush(account);
    return NextResponse.json({ status: status === "added" ? userOf(account)!.items.find((i) => i.key === key)!.status : status, merchant: receipt.merchant, symbol: token.symbol });
  } catch (e) {
    console.error(e);
    return bad((e as Error).message.split("\n")[0], 502);
  }
}
