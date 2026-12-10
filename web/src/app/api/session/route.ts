import { NextResponse, type NextRequest } from "next/server";
import { getAddress, isAddress } from "viem";
import { client } from "@/lib/chain";
import { issue, sessionMessage } from "@/lib/session.mjs";

const WEEK = 7 * 86_400_000;

export async function POST(req: NextRequest) {
  const { account, expires, signature } = (await req.json().catch(() => ({}))) as { account?: string; expires?: number; signature?: `0x${string}` };
  const secret = process.env.SESSION_SECRET;
  if (!secret) return NextResponse.json({ error: "SESSION_SECRET is not set" }, { status: 500 });
  const now = Date.now();
  if (!account || !isAddress(account) || !signature || !expires || expires < now || expires > now + 5 * WEEK) {
    return NextResponse.json({ error: "bad request" }, { status: 400 });
  }
  // verifyMessage covers smart wallets (ERC-1271 and ERC-6492)
  const ok = await client.verifyMessage({
    address: getAddress(account),
    message: sessionMessage(req.headers.get("host") ?? "", getAddress(account), expires),
    signature,
  });
  if (!ok) return NextResponse.json({ error: "signature does not match" }, { status: 401 });
  return NextResponse.json({ session: issue(secret, account, expires) });
}
