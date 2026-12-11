import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { bad, owner, view } from "@/lib/api";
import { userOf } from "@/lib/engine";
import { begin, providers, signState } from "@/lib/inbox.mjs";
import { disconnect } from "@/lib/inboxes";
import { callbackUrl } from "@/lib/origin";

const TEN_MINUTES = 600_000;

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as { account?: string; provider?: string } | null;
  const account = owner(req, body?.account);
  if (!account) return bad("authorize the agent again", 401);
  if (!providers().includes(body!.provider ?? "")) return bad("connect Gmail, or forward receipts to your private address");
  const nonce = randomBytes(16).toString("hex");
  const redirect = callbackUrl(req);
  let url: string;
  try {
    url = await begin(account, { nonce, redirect, state: signState(process.env.SESSION_SECRET!, account, nonce, Date.now() + TEN_MINUTES) });
  } catch (e) {
    console.warn("inbox connect", (e as Error).message.split("\n")[0]);
    return bad("could not start the sign in, try again", 502);
  }
  const res = NextResponse.json({ url });
  res.cookies.set("r2s_inbox", nonce, { httpOnly: true, sameSite: "lax", secure: redirect.startsWith("https"), path: "/api/inbox", maxAge: TEN_MINUTES / 1000 });
  return res;
}

export async function DELETE(req: NextRequest) {
  const account = owner(req, req.nextUrl.searchParams.get("account"));
  if (!account) return bad("authorize the agent again", 401);
  try {
    await disconnect(account);
  } catch (e) {
    console.warn("disconnect", (e as Error).message.split("\n")[0]);
    return bad("could not disconnect, try again", 502);
  }
  const user = userOf(account);
  return NextResponse.json({ user: user ? view(user) : null });
}
