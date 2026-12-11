// The Hostinger mailbox behind the forwarding addresses: a catch-all on the domain delivers into it.
import { dkimVerify } from "mailauth/lib/dkim/verify";

const API = "https://api.mail.hostinger.com/api/v1/mailboxes/";

export async function mailbox(path, env = process.env) {
  const r = await fetch(API + env.HOSTINGER_MAIL_BOX + "/folders/" + path, { headers: { authorization: "Bearer " + env.HOSTINGER_MAIL_TOKEN }, cache: "no-store" });
  if (!r.ok) throw new Error("mailbox " + r.status);
  return r;
}

// The addresses a message was delivered for. A forwarded receipt still names the user's own mailbox in To:,
// so the envelope recipient the mail server records ("Received: ... for <x>") counts too.
export function recipients(raw, listed, domain) {
  const head = raw.toString("latin1").split(/\r?\n\r?\n/, 1)[0];
  const envelope = [...head.matchAll(/\bfor\s+<([^<>\s]+)>/g)].map((m) => m[1]);
  return [...envelope, ...listed].filter((a) => a.toLowerCase().endsWith("@" + domain));
}

export async function dkimSummary(raw) {
  const { results } = await dkimVerify(raw);
  return results.map((r) => r.status.result + " d=" + r.signingDomain).join(", ") || "none";
}
