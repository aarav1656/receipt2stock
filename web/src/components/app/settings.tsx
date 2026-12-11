"use client";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Camera } from "@phosphor-icons/react";
import { BUYER } from "@/lib/chain";
import { BRANDS } from "@/lib/merchants.mjs";
import { money, short } from "@/components/format";
import { DEFAULTS, useR2S, type Payment } from "./account";
import { ConnectButtons, Forwarding, InboxRow } from "./inbox";
import { ErrorNote, Gate, Skeleton } from "./ui";

function Sources() {
  const r = useR2S();
  const inboxes = r.user?.sources?.inboxes ?? [];
  return (
    <section className="card" id="sources">
      <h2>Inboxes</h2>
      {inboxes.length ? <ul className="rows">{inboxes.map((i) => <InboxRow key={i.provider} inbox={i} />)}</ul> : <p className="muted">No inbox connected. Connect one and receipts arrive by themselves.</p>}
      <ConnectButtons except={inboxes.map((i) => i.provider)} />
      <details className="other">
        <summary>Other mailbox</summary>
        <Forwarding />
      </details>
    </section>
  );
}

function PayeeRow({ address, children }: { address: string; children: ReactNode }) {
  const r = useR2S();
  return (
    <li className="payee">
      <span>{children}</span>
      <select aria-label={"Merchant for " + address} defaultValue="" disabled={!!r.busy} onChange={(e) => e.target.value && void r.setPayee(address, e.target.value)}>
        <option value="">is…</option>
        {BRANDS.map((b) => <option key={b.name}>{b.name}</option>)}
      </select>
    </li>
  );
}

// name a merchant's address once; every later USDC payment to it buys that company's stock
function Payees() {
  const r = useR2S();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const named = Object.entries(r.user?.payees ?? {});
  const recent = useQuery({ queryKey: ["payments", r.address, named.length], queryFn: r.payments, enabled: open && !!r.user, retry: false });
  return (
    <section className="card" id="payments">
      <h2>USDC payments</h2>
      <p className="muted">Pay a merchant from this wallet? Name the address once and every later payment buys their stock.</p>
      {named.length > 0 && (
        <ul className="rows">
          {named.map(([a, m]) => (
            <li key={a} className="payee"><span>{m} · {short(a)}</span><button className="btn ghost sm" onClick={() => void r.setPayee(a, "")}>Remove</button></li>
          ))}
        </ul>
      )}
      {!r.user ? (
        <button className="btn ghost" disabled={!!r.busy} onClick={() => void r.join()}>{r.busy || "Turn on wallet payments"}</button>
      ) : (
        <details className="other" onToggle={(e) => setOpen(e.currentTarget.open)}>
          <summary>Add a merchant address</summary>
          {recent.isFetching && <Skeleton rows={2} label="Reading your recent payments from Base" />}
          {recent.error && <ErrorNote retry={() => void recent.refetch()}>{(recent.error as Error).message}</ErrorNote>}
          {recent.data?.length === 0 && <p className="muted">No unnamed USDC payments from this wallet in the last week. Paste an address.</p>}
          <ul className="rows">
            {recent.data?.map((p: Payment) => (
              <PayeeRow key={p.address} address={p.address}>
                <a href={"https://basescan.org/address/" + p.address} target="_blank" rel="noreferrer">{short(p.address)}</a> · {p.count} × · {money(p.usdc)}
              </PayeeRow>
            ))}
          </ul>
          <input aria-label="Merchant wallet address" placeholder="Paste a 0x address you pay" value={typed} onChange={(e) => setTyped(e.target.value.trim())} />
          {/^0x[0-9a-fA-F]{40}$/.test(typed) && <ul className="rows"><PayeeRow address={typed}>{short(typed)}</PayeeRow></ul>}
        </details>
      )}
    </section>
  );
}

function Photo() {
  const r = useR2S();
  return (
    <section className="card">
      <h2>Paid in a shop?</h2>
      <p className="muted">A photo of the paper receipt counts the same way.</p>
      {r.user?.active ? (
        <label className="btn ghost file">
          <Camera size={18} aria-hidden="true" />{r.busy || "Add a photo"}
          <input type="file" accept="image/*" disabled={!!r.busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) void r.photo(f); e.target.value = ""; }} />
        </label>
      ) : (
        <p className="note">Photo receipts buy once your weekly limit is set. <Link href="/start?step=2">Set your limit</Link></p>
      )}
    </section>
  );
}

function Amounts() {
  const r = useR2S();
  const s = r.user?.settings ?? DEFAULTS;
  const num = (field: "flat" | "pct" | "cap" | "threshold", label: string, max: number, min = 0.1) => (
    <label className="amount">
      <span>{label}</span>
      <input type="number" inputMode="decimal" min={min} max={max} step={field === "pct" ? 1 : 0.5} defaultValue={s[field]} key={s[field]} onBlur={(e) => +e.target.value !== s[field] && void r.save({ ...s, [field]: +e.target.value })} />
    </label>
  );
  return (
    <section className="card" id="amounts">
      <h2>Per purchase</h2>
      {!r.user?.active ? (
        <p className="muted">Each receipt sets aside {money(s.flat)} and buys at {money(s.threshold)}. Change the amounts once your weekly limit is set.</p>
      ) : (
        <>
          <div className="chips" role="group" aria-label="How much each purchase sets aside">
            <button className="chip" aria-pressed={s.mode === "flat"} onClick={() => void r.save({ ...s, mode: "flat" })}>Flat amount</button>
            <button className="chip" aria-pressed={s.mode === "pct"} onClick={() => void r.save({ ...s, mode: "pct" })}>Share of the bill</button>
          </div>
          <div className="fields">
            {s.mode === "flat" ? num("flat", "USDC per receipt", 5) : <>{num("pct", "Percent of the bill", 100, 1)}{num("cap", "Up to, USDC", 5)}</>}
            {num("threshold", "Buy a stock at, USDC", 5)}
          </div>
        </>
      )}
    </section>
  );
}

function Limit() {
  const r = useR2S();
  const [weekly, setWeekly] = useState(10);
  const [sure, setSure] = useState(false);
  return (
    <section className="card" id="limit">
      <h2>Weekly limit and stop</h2>
      {r.user?.active ? (
        <>
          <p className="muted">The agent spends at most your weekly limit. Setting a new one replaces it.</p>
          <label className="amount"><span>New limit, USDC a week</span><input type="number" inputMode="decimal" min={1} value={weekly || ""} onChange={(e) => setWeekly(+e.target.value)} /></label>
          {BUYER && <button className="btn ghost" disabled={!!r.busy || !(weekly >= 1)} onClick={() => void r.authorize(weekly)}>{r.busy || "Set new limit"}</button>}
          {sure ? (
            <div className="confirm">
              <p>The agent stops buying. Your shares stay in your wallet.</p>
              <button className="btn danger-fill" disabled={!!r.busy} onClick={() => void r.revoke().then(() => setSure(false))}>{r.busy || "Stop the agent"}</button>
              <button className="btn link" onClick={() => setSure(false)}>Keep it running</button>
            </div>
          ) : (
            <button className="btn ghost danger" onClick={() => setSure(true)}>Stop the agent</button>
          )}
        </>
      ) : (
        <>
          <p className="muted">{BUYER ? "The agent is off. No limit, no spending." : "Weekly buying opens with the Base mainnet launch. The agent spends nothing until you set a limit."}</p>
          {BUYER && <Link className="btn primary" href="/start?step=2">Set a weekly limit</Link>}
        </>
      )}
    </section>
  );
}

export function Settings() {
  return (
    <Gate title="Manage your sources and limits">
      <div className="split even">
        <div className="col"><Sources /><Photo /></div>
        <div className="col"><Limit /><Amounts /><Payees /></div>
      </div>
    </Gate>
  );
}
