"use client";
import { type ReactNode } from "react";
import { useConnect, type Connector } from "wagmi";
import { ArrowUpRight, WarningCircle } from "@phosphor-icons/react";
import { Logo, ticker } from "@/components/brand";
import { day, money, shares, units } from "@/components/format";
import { useR2S, type Item } from "./account";

export function Money({ value, size }: { value: number; size?: "xl" }) {
  const [whole, cents] = money(value).split(".");
  return <span className={size === "xl" ? "money xl" : "money"}>{whole}<small>.{cents}</small></span>;
}

export function Skeleton({ rows = 3, label = "Loading" }: { rows?: number; label?: string }) {
  return (
    <div className="skeleton" role="status" aria-label={label}>
      {Array.from({ length: rows }, (_, i) => <i key={i} />)}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      {children}
    </div>
  );
}

export function ErrorNote({ children, retry }: { children: ReactNode; retry?: () => void }) {
  return (
    <div className="note bad" role="alert">
      <WarningCircle size={20} weight="fill" aria-hidden="true" />
      <p>{children}</p>
      {retry && <button className="btn ghost sm" onClick={retry}>Try again</button>}
    </div>
  );
}

export function Meter({ value, max, label }: { value: number; max: number; label: string }) {
  return (
    <div className="meter" role="meter" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={max}>
      <i style={{ transform: `scaleX(${max > 0 ? Math.min(1, value / max) : 0})` }} />
    </div>
  );
}

const MARKS: Record<string, string> = { baseAccount: "#0000ff", walletConnect: "#3b99fc" };

// Base Account first, then every installed browser wallet, then WalletConnect for phones.
export function Wallets() {
  const { connectors, connect, isPending, error } = useConnect();
  const rank = (c: Connector) => (c.type === "baseAccount" ? 0 : c.type === "walletConnect" ? 2 : 1);
  return (
    <>
      <ul className="wallets">
        {[...connectors].sort((a, b) => rank(a) - rank(b)).map((c) => (
          <li key={c.uid}>
            <button disabled={isPending} onClick={() => connect({ connector: c, chainId: 8453 })}>
              {c.icon ? <img src={c.icon.trim()} alt="" width={32} height={32} /> : <i style={{ background: MARKS[c.type] }} aria-hidden="true" />}
              <span>{c.type === "walletConnect" ? "Phone wallet (WalletConnect)" : c.name}</span>
              <ArrowUpRight size={18} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      {error && <ErrorNote>{error.message.split("\n")[0]}</ErrorNote>}
    </>
  );
}

// connected and signed in, or the one thing to do about it
export function Gate({ title, children }: { title: string; children: ReactNode }) {
  const r = useR2S();
  const waking = !r.mounted || r.status === "reconnecting" || r.status === "connecting";
  if (waking && !r.address) return <Skeleton rows={4} label="Connecting your wallet" />;
  if (!r.address) {
    return (
      <section className="card gate">
        <h2>{title}</h2>
        <p>Connect the wallet that receives your shares.</p>
        <Wallets />
      </section>
    );
  }
  if (!r.signedIn) {
    return (
      <section className="card gate">
        <h2>{title}</h2>
        <p>One signature proves this wallet is yours. It moves no money, and it confirms you are not a US person.</p>
        <button className="btn primary" onClick={() => void r.signIn()} disabled={!!r.busy}>{r.busy || "Sign in"}</button>
        {r.error && <ErrorNote>{r.error}</ErrorNote>}
      </section>
    );
  }
  if (r.loading) return <Skeleton rows={4} label="Loading your account" />;
  return (
    <>
      {r.loadError && <ErrorNote retry={r.reload}>{r.loadError}</ErrorNote>}
      {r.error && <ErrorNote>{r.error}</ErrorNote>}
      {children}
    </>
  );
}

export const SOURCES: Record<string, string> = { inbox: "Inbox", gmail: "Inbox", email: "Forwarded mail", wallet: "Wallet payment", photo: "Photo" };
export const STATUSES: Record<string, string> = { pending: "Set aside", bought: "Bought", history: "In your year", cancelled: "Cancelled", refunded: "Refunded", skipped: "Not bought", info: "Needs you" };
const TONE: Record<string, string> = { bought: "ok", pending: "warn", info: "warn" };

const proofOf = (i: Item) => (i.proof?.startsWith("USDC payment") ? "Paid from your wallet" : i.source === "photo" ? "Receipt photo" : i.proof);

// one purchase as the slip it came from: who, how much, how far it got
export function ReceiptRow({ i }: { i: Item }) {
  const name = ticker(i.symbol);
  const moving = i.status === "pending" || i.status === "bought";
  return (
    <li className="slip" data-status={i.status}>
      <Logo name={i.merchant} />
      <div className="slip-who">
        <b>{i.merchant}</b>
        <span>{day(i.sent ?? i.at)} · {SOURCES[i.source] ?? i.source}</span>
      </div>
      <div className="slip-sum">
        <b>{i.total ? <>{i.total.toLocaleString("en-US", { minimumFractionDigits: 2 })} {i.currency}</> : i.status === "info" ? "Action" : ""}</b>
        <span className={"tag " + (TONE[i.status] ?? "")}>{i.status === "bought" && i.shares ? shares(i.shares) + " " + name : STATUSES[i.status] ?? i.status}</span>
      </div>
      {moving && (
        <ol className="track" aria-label="Progress">
          <li data-on="true">{i.source === "wallet" || i.source === "photo" ? "Purchase seen" : "Receipt verified"}</li>
          <li data-on="true">{money(units(i.units))} set aside for {name}</li>
          <li data-on={i.status === "bought"}>{i.status === "bought" ? "Shares in your wallet" : "Buys at your threshold"}</li>
        </ol>
      )}
      <p className="slip-proof">
        {i.status === "cancelled" && "Refunded before buying, " + money(units(i.units)) + " released. "}
        {i.status === "refunded" && "Refunded by the merchant. The shares stay yours. "}
        {i.status === "history" && "Paid before you connected. "}
        {[proofOf(i), i.note].filter(Boolean).join(" · ")}
        {i.code && <> · confirmation code <b>{i.code}</b></>}
        {i.link && <> · <a href={i.link} target="_blank" rel="noreferrer">Confirm forwarding</a></>}
        {i.tx && <> · <a href={"https://basescan.org/tx/" + i.tx} target="_blank" rel="noreferrer">Basescan {i.tx.slice(0, 10)}…</a> · <a href={"/c/" + i.tx}>Share card</a></>}
      </p>
    </li>
  );
}
