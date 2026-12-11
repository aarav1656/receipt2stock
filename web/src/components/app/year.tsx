"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { DownloadSimple, XLogo } from "@phosphor-icons/react";
import { Logo, company, ticker } from "@/components/brand";
import { day, money } from "@/components/format";
import { useR2S, type Year } from "./account";
import { Forwarding } from "./inbox";
import { Empty, Gate, Meter, Money, Skeleton } from "./ui";

// counts to the value once; the real figure is shown at once when motion is reduced
function useCountUp(to: number, ms = 900) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return setN(to);
    let frame = 0;
    const start = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / ms);
      setN(to * (1 - (1 - k) ** 3));
      if (k < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [to, ms]);
  return n;
}

const line = (y: Year) => `I paid ${y.merchants.length} ${y.merchants.length === 1 ? "company" : "companies"} ${money(y.totalUsd, 0)} this year. Now every bill buys me their stock.`;

function download(y: Year) {
  const canvas = document.createElement("canvas");
  const rows = Math.min(y.merchants.length, 8);
  canvas.width = 1200;
  canvas.height = 780 + rows * 92;
  const g = canvas.getContext("2d")!;
  const face = getComputedStyle(document.body).fontFamily;
  const text = (s: string, x: number, yy: number, size: number, color: string, weight = 500, align: CanvasTextAlign = "left") => {
    g.font = `${weight} ${size}px ${face}`;
    g.fillStyle = color;
    g.textAlign = align;
    g.fillText(s, x, yy);
  };
  g.fillStyle = "#1f3ae0";
  g.fillRect(0, 0, 1200, canvas.height);
  g.fillStyle = "#ffffff";
  g.fillRect(80, 80, 1040, canvas.height - 160);
  text("My year in companies", 150, 210, 56, "#0e1221", 750);
  text("since " + day(y.since), 150, 262, 30, "#656b82");
  text(money(y.totalUsd), 150, 400, 112, "#0e1221", 800);
  text(y.purchases + " receipts, signed by the merchants", 150, 456, 30, "#656b82");
  y.merchants.slice(0, 8).forEach((m, i) => {
    const top = 570 + i * 92;
    text(m.merchant + " → " + ticker(m.symbol), 150, top, 40, "#0e1221", 650);
    text(money(m.totalUsd), 1050, top, 40, "#0e1221", 650, "right");
  });
  text("Receipt2Stock", 150, canvas.height - 150, 36, "#1f3ae0", 800);
  const a = document.createElement("a");
  a.href = canvas.toDataURL("image/png");
  a.download = "my-year-in-companies.png";
  a.click();
}

// the brands most people pay, offered when a mailbox has shown only a few
const COMMON = ["Netflix", "Amazon", "Apple", "Uber", "YouTube", "Google", "Microsoft", "DoorDash", "Starbucks"];

function Companies({ year }: { year: Year }) {
  const top = Math.max(...year.merchants.map((m) => m.totalUsd), 1);
  return (
    <ul className="rows rise">
      {year.merchants.map((m, i) => (
        <li key={m.merchant} style={{ animationDelay: Math.min(i, 12) * 70 + "ms" }}>
          <Logo name={m.merchant} />
          <div>
            <b>{m.merchant}</b>
            <small>{m.count} {m.count === 1 ? "payment" : "payments"} · buys {company(m.symbol)} ({ticker(m.symbol)})</small>
            <Meter value={m.totalUsd} max={top} label={m.merchant + " share of your year"} />
          </div>
          <span className="right">{money(m.totalUsd)}</span>
        </li>
      ))}
    </ul>
  );
}

// under three companies a big total says little: show what was found and what else counts
function Early({ year }: { year: Year }) {
  const [more, setMore] = useState(false);
  const seen = new Set(year.merchants.map((m) => m.merchant));
  return (
    <div className="col">
      <section className="card reveal">
        <h2>Found {year.purchases} {year.purchases === 1 ? "receipt" : "receipts"} so far</h2>
        <p className="muted">{money(year.totalUsd)} paid since {day(year.since)}, signed by the merchant. From now on, each new one buys you stock.</p>
        <Companies year={year} />
      </section>
      <section className="card">
        <h2>Pay any of these? Their receipts count too</h2>
        <ul className="unseen">
          {COMMON.filter((n) => !seen.has(n)).slice(0, 6).map((n) => (
            <li key={n}><Logo name={n} size={40} /><b>{n}</b><small>not seen in this inbox yet</small></li>
          ))}
        </ul>
        <button className="btn ghost" aria-expanded={more} onClick={() => setMore(!more)}>Connect another inbox</button>
        {more && <div className="other open"><Forwarding /></div>}
        <Link href="/brands">All supported brands</Link>
      </section>
    </div>
  );
}

export function Reveal({ year }: { year: Year }) {
  return year.merchants.length < 3 ? <Early year={year} /> : <Full year={year} />;
}

function Full({ year }: { year: Year }) {
  const total = useCountUp(year.totalUsd);
  return (
    <div className="split">
      <section className="card reveal">
        <p className="label">You paid these companies since {day(year.since)}</p>
        <Money value={total} size="xl" />
        <p className="muted">{year.purchases} receipts signed by the merchants. From now on, each of these buys you stock.</p>
        <Companies year={year} />
      </section>
      <aside className="col">
        <section className="share-card">
          <p>My year in companies</p>
          <b>{money(year.totalUsd, 0)}</b>
          <span>{year.merchants.length} companies, {year.purchases} receipts</span>
          <div className="share-logos">{year.merchants.slice(0, 8).map((m) => <Logo key={m.merchant} name={m.merchant} size={36} />)}</div>
          <div className="share-acts">
            <button className="btn light sm" onClick={() => download(year)}><DownloadSimple size={16} aria-hidden="true" />Save image</button>
            <a className="btn outline sm" target="_blank" rel="noreferrer" href={"https://x.com/intent/post?text=" + encodeURIComponent(line(year) + " @buildonbase")}><XLogo size={16} aria-hidden="true" />Post on X</a>
          </div>
        </section>
      </aside>
    </div>
  );
}

function Mine() {
  const r = useR2S();
  const year = r.user?.year;
  if (year?.merchants.length) return <Reveal year={year} />;
  const scanning = r.user?.sources?.inboxes.some((i) => i.state === "scanning");
  return (
    <section className="card">
      {scanning ? <Skeleton rows={4} label="Reading your receipts" /> : (
        <Empty title={r.user?.sources?.inboxes.length ? "No merchant receipts in the last year" : "Your year is one tap away"}>
          <p>{r.user?.sources?.inboxes.length ? "New receipts from supported brands appear here as they arrive." : "Connect your inbox and see what you paid each company over the last twelve months."}</p>
          <Link className="btn primary" href={r.user?.sources?.inboxes.length ? "/brands" : "/start"}>{r.user?.sources?.inboxes.length ? "See supported brands" : "Connect your inbox"}</Link>
        </Empty>
      )}
    </section>
  );
}

export function YearView() {
  return (
    <Gate title="Your year in companies">
      <Mine />
    </Gate>
  );
}
