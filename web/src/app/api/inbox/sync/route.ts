import { NextResponse, type NextRequest } from "next/server";
import { bad, owner, view } from "@/lib/api";
import { userOf } from "@/lib/engine";
import { scanning, sync } from "@/lib/inboxes";

// ponytail: per-instance memory limit; the whole app is one instance
const last = new Map<string, number>();

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as { account?: string } | null;
  const account = owner(req, body?.account);
  if (!account) return bad("authorize the agent again", 401);
  if (!userOf(account)?.linked?.gmail) return bad("connect an inbox first");
  if (!scanning(account)) {
    if (Date.now() - (last.get(account) ?? 0) < 30_000) return bad("checked a moment ago, try again shortly", 429);
    last.set(account, Date.now());
  }
  // a long first scan keeps running; the view reports it as it goes
  await Promise.race([sync(account), new Promise((f) => setTimeout(f, 20_000))]);
  return NextResponse.json({ user: view(userOf(account)!) });
}
