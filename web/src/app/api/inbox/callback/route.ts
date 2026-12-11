// The consent screen sends the browser back here.
import { after, NextResponse, type NextRequest } from "next/server";
import { getAddress } from "viem";
import { abandon, parseState } from "@/lib/inbox.mjs";
import { connect, sync } from "@/lib/inboxes";
import { callbackUrl, origin } from "@/lib/origin";

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const back = (query: string) => {
    const res = NextResponse.redirect(origin(req) + "/start?" + query, 303);
    res.cookies.set("r2s_inbox", "", { path: "/api/inbox", maxAge: 0 });
    return res;
  };
  const failed = (reason: string) => back("inbox=failed&reason=" + encodeURIComponent(reason));

  const state = parseState(process.env.SESSION_SECRET ?? "", q.get("state"));
  if (!state) return failed("That sign in link expired. Start the connection again.");
  if (req.cookies.get("r2s_inbox")?.value !== state.nonce) {
    await abandon(state.nonce).catch((e: Error) => console.warn("inbox abandon", e.message));
    return failed("This sign in was started in another browser. Start the connection from here.");
  }
  try {
    await connect(getAddress(state.account), { nonce: state.nonce, query: q, redirect: callbackUrl(req) });
  } catch (e) {
    const why = (e as Error).message.split("\n")[0];
    console.warn("inbox connect", why);
    return failed(/^(Reading|Google|Gmail)/.test(why) ? why : "Could not connect your inbox. Try again.");
  }
  after(() => sync(state.account));
  return back("inbox=connected");
}
