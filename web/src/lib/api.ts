// Shared by the session authed routes: who is asking, and what they see.
import { NextResponse, type NextRequest } from "next/server";
import { getAddress, isAddress, type Address } from "viem";
import { active, type User } from "./engine";
import { mode, providers } from "./inbox.mjs";
import { yearOf } from "./ledger.mjs";
import { check } from "./session.mjs";

export const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

// every route below acts only for the wallet that signed the session
export function owner(req: NextRequest, account: unknown): Address | null {
  const secret = process.env.SESSION_SECRET;
  if (typeof account !== "string" || !isAddress(account) || !secret) return null;
  return check(secret, req.headers.get("x-session"), account) ? getAddress(account) : null;
}

export const view = (user: User) => {
  const email = user.inbox + "@" + process.env.INBOUND_DOMAIN;
  return {
    email,
    active: active(user),
    settings: user.settings,
    payees: user.payees ?? {},
    sources: {
      // the grant and the read cursor stay on the server
      inboxes: Object.entries(user.linked ?? {}).map(([provider, { token, connection, seen, ...inbox }]) => ({ provider, ...inbox })),
      providers: providers(),
      // what the consent screen asks for: "read" with our own Google client, "full" mail access through Composio
      access: mode() === "composio" ? "full" : "read",
      forward: { address: email },
      payees: user.payees ?? {},
    },
    year: yearOf(user.items),
    items: [...user.items].sort((a, b) => b.at - a.at).slice(0, 200).map(({ batch, batchAt, retryAt, ...item }) => item),
  };
};
