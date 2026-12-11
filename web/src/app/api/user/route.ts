import { NextResponse, type NextRequest } from "next/server";
import { getAddress, isAddress, isAddressEqual, type Address } from "viem";
import { BUYER, USDC, buyerAbi, client } from "@/lib/chain";
import { BRANDS } from "@/lib/merchants.mjs";
import { active, recentPayments, register, setPayee, stop, updateSettings, userOf, type User } from "@/lib/engine";
import type { Permission } from "@/lib/execute";
import { check } from "@/lib/session.mjs";

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

const view = (user: User) => ({
  email: user.inbox + "@" + process.env.INBOUND_DOMAIN,
  active: active(user),
  settings: user.settings,
  payees: user.payees ?? {},
  items: user.items.slice(-100).reverse().map(({ batch, batchAt, retryAt, ...item }) => item),
});

// every route below acts only for the wallet that signed the session
function owner(req: NextRequest, account: unknown): Address | null {
  const secret = process.env.SESSION_SECRET;
  if (typeof account !== "string" || !isAddress(account) || !secret) return null;
  return check(secret, req.headers.get("x-session"), account) ? getAddress(account) : null;
}

// whether the wallet set a weekly limit; the RPC read can trail the wallet's receipt by a block or two
async function limited(account: Address) {
  if (!BUYER) return false;
  for (let i = 0; i < 4; i++) {
    if (await client.readContract({ address: BUYER, abi: buyerAbi, functionName: "weeklyLimit", args: [account] })) return true;
    await new Promise((f) => setTimeout(f, 1500));
  }
  return false;
}

export async function GET(req: NextRequest) {
  const account = owner(req, req.nextUrl.searchParams.get("account"));
  if (!account) return bad("authorize the agent again", 401);
  if (req.nextUrl.searchParams.has("payments")) {
    try {
      return NextResponse.json({ payments: await recentPayments(account) });
    } catch (e) {
      console.warn("payments", (e as Error).message.split("\n")[0]);
      return bad("could not read your recent payments, try again", 502);
    }
  }
  const user = userOf(account);
  return NextResponse.json({ user: user ? view(user) : null });
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as { account?: string; permission?: Permission; signature?: `0x${string}`; settings?: unknown; allowance?: boolean; payee?: { address?: string; merchant?: string } } | null;
  const account = owner(req, body?.account);
  if (!account) return bad("authorize the agent again", 401);
  const { permission: p, signature, settings, payee, allowance } = body!;
  if (payee) {
    const { address, merchant = "" } = payee;
    if (!userOf(account)) return bad("grant an allowance first");
    if (!address || !isAddress(address) || (merchant && !BRANDS.some((b) => b.name === merchant))) return bad("send a wallet address and a listed merchant");
    if (merchant && [account, BUYER, USDC].some((a) => a && isAddressEqual(a, address))) return bad("that address is not a merchant");
    return NextResponse.json({ user: view(await setPayee(account, address, merchant)) });
  }
  if (!process.env.INBOUND_DOMAIN) return bad("INBOUND_DOMAIN is not set", 500);
  if (allowance) {
    if (!(await limited(account))) return bad("set a weekly limit for this app from your wallet first");
    return NextResponse.json({ user: view(await register(account, null, null, settings)) });
  }
  if (!p) return userOf(account) ? NextResponse.json({ user: view(await updateSettings(account, settings)) }) : bad("grant an allowance first");
  const ours = BUYER && signature && isAddress(p.account) && isAddressEqual(p.account, account) && isAddress(p.spender) && isAddressEqual(p.spender, BUYER) && isAddress(p.token) && isAddressEqual(p.token, USDC);
  if (!ours) return bad("that permission is not for this app");
  return NextResponse.json({ user: view(await register(account, p, signature, settings)) });
}

export async function DELETE(req: NextRequest) {
  const account = owner(req, req.nextUrl.searchParams.get("account"));
  if (!account) return bad("authorize the agent again", 401);
  return NextResponse.json({ user: userOf(account) ? view(await stop(account)) : null });
}
