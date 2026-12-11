"use client";
import Link from "next/link";
import { allocation } from "@/lib/ledger.mjs";
import { subscriptions } from "@/lib/subscriptions.mjs";
import { Logo, company, ticker } from "@/components/brand";
import { money, shares, units } from "@/components/format";
import type { Prices } from "@/components/server/prices";
import { DEFAULTS, useR2S } from "./account";
import { Empty, Gate, Money } from "./ui";

type Sub = { merchant: string; plan: string; symbol: string; units: number; count: number };

function Bills({ prices }: { prices: Prices }) {
  const r = useR2S();
  const settings = r.user?.settings ?? DEFAULTS;
  // inbox and history receipts repeat like forwarded ones; history counts at what the next one will set aside
  const items = (r.user?.items ?? []).map((i) => ({
    ...i,
    source: i.source === "inbox" || i.source === "gmail" ? "email" : i.source,
    status: i.status === "history" ? "pending" : i.status,
    units: i.units && i.units !== "0" ? i.units : i.total ? String(allocation(i.usd ?? i.total, settings)) : undefined,
  }));
  const subs = (subscriptions(items) as Sub[]).sort((a, b) => b.units - a.units);
  const monthly = subs.reduce((s, x) => s + units(x.units), 0);
  if (!subs.length) {
    const connected = !!r.user?.sources?.inboxes.length;
    return (
      <section className="card">
        <Empty title="No repeating bills yet">
          <p>Netflix, iCloud+, YouTube Premium, Amazon Prime, Microsoft 365 and Uber One show up here from your own receipts.</p>
          <Link className="btn primary" href={connected ? "/activity" : "/start"}>{connected ? "See your receipts" : "Connect your inbox"}</Link>
        </Empty>
      </section>
    );
  }
  return (
    <>
      <section className="card totals">
        <div><p className="label">Into stock each month</p><Money value={monthly} size="xl" /></div>
        <div><p className="label">A year of this</p><Money value={monthly * 12} size="xl" /></div>
      </section>
      <section className="card">
        <h2>{subs.length} repeating {subs.length === 1 ? "bill" : "bills"}</h2>
        <ul className="rows">
          {subs.map((s) => {
            const price = prices.by[s.symbol]?.usd;
            return (
              <li key={s.merchant + s.plan}>
                <Logo name={s.merchant} />
                <div><b>{s.plan}</b><small>buys {company(s.symbol)} ({ticker(s.symbol)}){price ? ", about " + shares((units(s.units) * 12) / price) + " sh a year" : ""}</small></div>
                <span className="right">{money(units(s.units))}<small>a month</small><small>{money(units(s.units) * 12)} a year</small></span>
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}

export function Subscriptions({ prices }: { prices: Prices }) {
  return (
    <Gate title="See what your bills add up to">
      <Bills prices={prices} />
    </Gate>
  );
}
