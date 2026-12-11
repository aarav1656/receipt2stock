"use client";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight, Check, Envelope, Eye, HandPointing, LinkBreak, LockKey, ProhibitInset, Warning } from "@phosphor-icons/react";
import { BUYER } from "@/lib/chain";
import { Logo } from "@/components/brand";
import { money } from "@/components/format";
import { useR2S } from "./account";
import { ConnectButtons, Forwarding, InboxRow } from "./inbox";
import { Reveal } from "./year";
import { ErrorNote, ReceiptRow, Skeleton, Wallets } from "./ui";

const STEPS = ["Wallet", "Weekly limit", "Inbox"];

function WalletStep() {
  const r = useR2S();
  if (!r.mounted || ((r.status === "reconnecting" || r.status === "connecting") && !r.address)) return <Skeleton label="Connecting your wallet" />;
  return !r.address ? (
    <>
      <h1>Where should your shares go?</h1>
      <p className="lede">They land in your own wallet on Base. Pick the one you use.</p>
      <Wallets />
    </>
  ) : (
    <>
      <h1>Sign in with this wallet</h1>
      <p className="lede">One signature proves the wallet is yours. It moves no money, and it confirms you are not a US person.</p>
      <button className="btn primary lg" disabled={!!r.busy} onClick={() => void r.signIn()}>{r.busy || "Sign in"}</button>
      <button className="btn link" onClick={r.signOut}>Use a different wallet</button>
    </>
  );
}

function LimitStep({ next }: { next: () => void }) {
  const r = useR2S();
  const [weekly, setWeekly] = useState(10);
  if (r.user?.active) {
    return (
      <>
        <h1>Your weekly limit is set</h1>
        <p className="lede">The agent buys within it and nothing more. Change or stop it in settings.</p>
        <button className="btn primary lg" onClick={next}>Continue<ArrowRight size={18} aria-hidden="true" /></button>
      </>
    );
  }
  return (
    <>
      <h1>How much may the agent spend a week?</h1>
      <p className="lede">Each receipt sets aside {money(1)}. The contract refuses anything past your weekly limit and delivers every share to your wallet.</p>
      <div className="chips big" role="group" aria-label="Weekly limit in USDC">
        {[5, 10, 25, 50].map((n) => <button key={n} className="chip" aria-pressed={weekly === n} onClick={() => setWeekly(n)}>${n}</button>)}
      </div>
      <label className="amount">
        <span>USDC a week</span>
        <input type="number" inputMode="decimal" min={1} value={weekly || ""} onChange={(e) => setWeekly(+e.target.value)} />
      </label>
      {BUYER ? (
        <>
          <button className="btn primary lg" disabled={!!r.busy || !(weekly >= 1)} onClick={() => void r.authorize(weekly)}>{r.busy || (weekly >= 1 ? "Set " + money(weekly) + " a week" : "Enter at least $1")}</button>
          <p className="muted">{r.smart ? "One signature in Base Account." : "Two transactions: approve USDC, then set the limit. A little ETH on Base covers gas."}</p>
          <button className="btn link" onClick={next}>Connect my inbox first</button>
        </>
      ) : (
        <>
          <p className="note"><LockKey size={20} aria-hidden="true" />Weekly buying opens with the Base mainnet launch. Connect your inbox now and your year fills in today.</p>
          <button className="btn primary lg" onClick={next}>Continue to your inbox<ArrowRight size={18} aria-hidden="true" /></button>
        </>
      )}
    </>
  );
}

// the one screen of Google's that looks like a stop, drawn so the tap past it is known before it appears
function ConsentGuide() {
  return (
    <figure className="consent">
      <figcaption>Google shows a caution screen for apps still in review. Choose <b>Advanced</b>, then the <b>Go to</b> link. It names this site&apos;s address, and Google adds a caution word beside it.</figcaption>
      <div className="frames" aria-hidden="true">
        <div className="frame">
          <Warning size={22} weight="fill" />
          <p>Google hasn&apos;t verified this app</p>
          <i /><i />
          <span className="tap">Advanced<HandPointing size={18} weight="fill" /></span>
        </div>
        <div className="frame">
          <i /><i />
          <span className="done">Advanced</span>
          <i />
          <span className="tap url"><span>Go to receipt2stock-<wbr />production.<wbr />up.railway.app</span><HandPointing size={18} weight="fill" /></span>
        </div>
      </div>
    </figure>
  );
}

const SCAN_BRANDS = ["Netflix", "Uber", "Amazon", "Apple", "Google"];

function InboxStep({ failed }: { failed: string | null }) {
  const r = useR2S();
  const inboxes = r.user?.sources?.inboxes ?? [];
  const scanning = inboxes.filter((i) => i.state === "scanning");
  const year = r.user?.year;

  if (scanning.length) {
    // receipts the scan has verified so far, newest first; each one lands as it is found
    const found = (r.user?.items ?? []).filter((i) => i.source === "inbox");
    return (
      <>
        <h1>Reading your receipts</h1>
        <p className="lede" role="status">{scanning.reduce((s, i) => s + i.scanned, 0)} messages from supported merchants checked, {found.length} {found.length === 1 ? "receipt" : "receipts"} verified.</p>
        <div className="scan" aria-hidden="true">
          {SCAN_BRANDS.map((name, i) => <span key={name} style={{ animationDelay: i * 0.35 + "s" }}><Logo name={name} size={48} /></span>)}
        </div>
        {found.length > 0 && <ul className="slips rise" aria-label="Receipts found">{found.slice(0, 5).map((i) => <ReceiptRow key={i.key} i={i} />)}</ul>}
        <p className="muted">A full year can take a few minutes. You can leave this page and it keeps reading.</p>
        <Link className="btn ghost" href="/home">Open my home</Link>
        <ul className="rows">{inboxes.map((i) => <InboxRow key={i.provider} inbox={i} />)}</ul>
      </>
    );
  }
  if (inboxes.length) {
    return (
      <>
        <h1>{year?.merchants.length ? "Your year in companies" : "Your inbox is connected"}</h1>
        <p className="lede">From now on, each new receipt from these companies buys you their stock.</p>
        {year?.merchants.length ? <Reveal year={year} /> : <p className="note">No merchant receipts from the last 12 months in this mailbox yet. New ones appear as they arrive.</p>}
        <Link className="btn primary lg" href="/home">Open my home<ArrowRight size={18} aria-hidden="true" /></Link>
        <ul className="rows">{inboxes.map((i) => <InboxRow key={i.provider} inbox={i} />)}</ul>
      </>
    );
  }
  return (
    <>
      <h1>Connect your inbox</h1>
      <p className="lede">One tap. From then on, each receipt from a company you pay buys you its stock.</p>
      {failed && <ErrorNote>{failed}</ErrorNote>}
      <ConsentGuide />
      <ConnectButtons />
      <ul className="assure">
        <li><Eye size={20} aria-hidden="true" />Read-only access to your mail</li>
        <li><ProhibitInset size={20} aria-hidden="true" />It cannot send or delete anything</li>
        <li><Envelope size={20} aria-hidden="true" /><span>Opens only mail from the stores on <Link href="/brands">Brands</Link></span></li>
        <li><Check size={20} aria-hidden="true" />Past receipts build your year and never spend</li>
        <li><LinkBreak size={20} aria-hidden="true" />Disconnect revokes the access at Google</li>
      </ul>
      <details className="other">
        <summary>Other mailbox</summary>
        <Forwarding />
      </details>
      <Link className="btn link" href="/home">Skip for now</Link>
    </>
  );
}

export function Start() {
  const r = useR2S();
  const params = useSearchParams();
  const router = useRouter();
  const result = params.get("inbox");
  const asked = Number(params.get("step"));
  const step = !r.address || !r.signedIn ? 1 : result || asked === 3 || r.user?.sources?.inboxes.length ? 3 : asked === 2 || !r.user?.active ? 2 : 3;
  const go = (n: number) => router.replace("/start?step=" + n, { scroll: false });
  return (
    <div className="start">
      <ol className="progress" aria-label={"Step " + step + " of 3"}>
        {STEPS.map((label, i) => (
          <li key={label} data-done={i + 1 < step || (i === 1 && r.user?.active)} aria-current={i + 1 === step ? "step" : undefined}>
            {r.signedIn && i > 0 ? <button onClick={() => go(i + 1)}>{label}</button> : <span>{label}</span>}
          </li>
        ))}
      </ol>
      <section className="start-panel">
        {step === 1 ? <WalletStep /> : r.loading ? <Skeleton label="Loading your account" /> : step === 2 ? <LimitStep next={() => go(3)} /> : <InboxStep failed={result === "failed" ? params.get("reason") ?? "The connection did not complete. Try again." : null} />}
        {r.loadError && <ErrorNote retry={r.reload}>{r.loadError}</ErrorNote>}
        {r.error && <ErrorNote>{r.error}</ErrorNote>}
      </section>
    </div>
  );
}
