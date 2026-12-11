"use client";
import { useState } from "react";
import { BRANDS } from "@/lib/merchants.mjs";
import { ago } from "@/components/format";
import { useR2S, type Inbox, type Provider } from "./account";

export const PROVIDERS: { id: Provider; name: string; logo: string; button: string }[] = [
  { id: "gmail", name: "Gmail", logo: "/brands/google.png", button: "Continue with Google" },
  { id: "outlook", name: "Outlook", logo: "/brands/microsoft.png", button: "Continue with Microsoft" },
];

export function ConnectButtons({ except = [] }: { except?: Provider[] }) {
  const r = useR2S();
  // the server names the providers it can connect; before an account exists, offer both and show its answer
  const offered = r.user?.sources?.providers ?? (["gmail"] as Provider[]);
  return (
    <div className="providers">
      {PROVIDERS.filter((p) => !except.includes(p.id) && offered.includes(p.id)).map((p) => (
        <button key={p.id} className="btn provider" disabled={!!r.busy} onClick={() => void r.connectInbox(p.id)}>
          <img src={p.logo} alt="" width={22} height={22} />
          {p.button}
        </button>
      ))}
      {r.busy && <p className="muted" role="status">{r.busy}…</p>}
    </div>
  );
}

export function InboxRow({ inbox }: { inbox: Inbox }) {
  const r = useR2S();
  const p = PROVIDERS.find((x) => x.id === inbox.provider)!;
  const status = inbox.state === "scanning" ? "Reading your last 12 months, " + inbox.scanned + " messages so far" : inbox.state === "error" ? inbox.error ?? "The last check failed" : "Live" + (inbox.lastSyncAt ? ", checked " + ago(inbox.lastSyncAt) : "");
  return (
    <li className="inbox">
      <img src={p.logo} alt="" width={36} height={36} />
      <div>
        <b>{inbox.email}</b>
        <small data-state={inbox.state}>{status}</small>
      </div>
      <div className="inbox-acts">
        <button className="btn ghost sm" disabled={!!r.busy} onClick={() => void r.syncInbox()}>Check now</button>
        <button className="btn ghost sm danger" disabled={!!r.busy} onClick={() => void r.disconnectInbox(inbox.provider)}>Disconnect</button>
      </div>
    </li>
  );
}

function Copy({ value, label }: { value: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button className="copy" aria-label={"Copy " + label} onClick={() => void navigator.clipboard.writeText(value).then(() => setDone(true))}>
      <code>{value}</code>
      <span>{done ? "Copied" : "Copy"}</span>
    </button>
  );
}

const STARTERS = ["Netflix", "Uber", "Amazon", "Apple", "YouTube", "Google", "Microsoft", "DoorDash"];

// any other mailbox: a private address plus one forwarding rule
export function Forwarding() {
  const r = useR2S();
  const [picked, setPicked] = useState(STARTERS);
  const address = r.user?.sources?.forward.address ?? r.user?.email;
  if (!address) {
    return (
      <>
        <p>Any other mailbox forwards receipts to a private address of yours.</p>
        <button className="btn ghost" disabled={!!r.busy} onClick={() => void r.join()}>{r.busy || "Create my forwarding address"}</button>
      </>
    );
  }
  const domains = BRANDS.filter((b) => picked.includes(b.name)).flatMap((b) => b.domains);
  const codes = (r.user?.items ?? []).filter((i) => i.status === "info" && (i.code || i.link));
  return (
    <>
      <p>Your private receipt address:</p>
      <Copy value={address} label="forwarding address" />
      <p>Add a mail rule that forwards these senders to it:</p>
      <div className="chips">
        {BRANDS.filter((b) => STARTERS.includes(b.name)).map((b) => (
          <button key={b.name} className="chip" aria-pressed={picked.includes(b.name)} onClick={() => setPicked(picked.includes(b.name) ? picked.filter((x) => x !== b.name) : [...picked, b.name])}>{b.name}</button>
        ))}
      </div>
      <Copy value={domains.join(" OR ")} label="sender list" />
      <p className="muted">Gmail: Settings, Forwarding, add the address, then a filter on From with this list. Outlook: Settings, Mail, Rules, Redirect to the address. A confirmation code sent to the address shows here.</p>
      {codes.map((i) => (
        <p key={i.key} className="note">
          {i.merchant}: {i.code && <b>{i.code}</b>} {i.link && <a href={i.link} target="_blank" rel="noreferrer">Confirm forwarding</a>}
        </p>
      ))}
    </>
  );
}
