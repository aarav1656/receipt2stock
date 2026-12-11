"use client";
import Link from "next/link";
import { useReadContracts } from "wagmi";
import { erc20Abi, parseAbi, type Address } from "viem";
import { ArrowRight } from "@phosphor-icons/react";
import { BUYER, buyerAbi, stockAbi } from "@/lib/chain";
import { spendPermissionManagerAddress } from "@/lib/spm";
import { BRANDS } from "@/lib/merchants.mjs";
import markets from "../../../data/markets.json";
import { Logo, company, ticker } from "@/components/brand";
import { money, shares, units } from "@/components/format";
import type { Prices } from "@/components/server/prices";
import { useR2S, type Item } from "./account";
import { Empty, ErrorNote, Gate, Meter, Money, ReceiptRow, Skeleton } from "./ui";

const periodAbi = parseAbi([
  "struct SpendPermission { address account; address spender; address token; uint160 allowance; uint48 period; uint48 start; uint48 end; uint256 salt; bytes extraData; }",
  "struct PeriodSpend { uint48 start; uint48 end; uint160 spend; }",
  "function getCurrentPeriod(SpendPermission spendPermission) view returns (PeriodSpend)",
]);

// the stocks a receipt can buy: what this app ever delivers
const HELD = markets.buyable.filter((m) => BRANDS.some((b) => b.symbol === m.symbol));
const brandFor = (symbol: string) => BRANDS.find((b) => b.symbol === symbol)!.name;

export function useHoldings(prices: Prices) {
  const r = useR2S();
  const read = useReadContracts({
    contracts: HELD.flatMap((m) => [
      { address: m.address as Address, abi: erc20Abi, functionName: "balanceOf", args: [r.address!] } as const,
      { address: m.address as Address, abi: stockAbi, functionName: "balanceOfUI", args: [r.address!] } as const,
    ]),
    query: { enabled: !!r.address, refetchInterval: 20_000 },
  });
  const list = HELD.map((m, i) => {
    const raw = Number((read.data?.[i * 2]?.result as bigint | undefined) ?? 0n) / 10 ** m.decimals;
    const held = Number((read.data?.[i * 2 + 1]?.result as bigint | undefined) ?? 0n) / 10 ** m.decimals;
    const price = prices.by[m.symbol];
    return { ...m, held, value: raw * (price?.usd ?? 0), nav: !!price?.nav };
  }).filter((m) => m.held > 0).sort((a, b) => b.value - a.value);
  const failed = !!read.error || !!read.data?.some((d) => d.status === "failure");
  return { list, total: list.reduce((s, m) => s + m.value, 0), loading: !!r.address && read.isPending, failed, reload: () => void read.refetch() };
}

// this week's allowance, read from the contract that enforces it
function Allowance() {
  const r = useR2S();
  const p = r.grant?.permission;
  const eoa = useReadContracts({
    contracts: [
      { address: BUYER!, abi: buyerAbi, functionName: "weeklyLimit", args: [r.address!] },
      { address: BUYER!, abi: buyerAbi, functionName: "spendable", args: [r.address!] },
    ],
    query: { enabled: !!BUYER && !!r.address && !p, refetchInterval: 20_000 },
  });
  const sp = useReadContracts({
    contracts: [{ address: spendPermissionManagerAddress, abi: periodAbi, functionName: "getCurrentPeriod", args: p ? [{ ...p, allowance: BigInt(p.allowance), salt: BigInt(p.salt) } as never] : undefined }],
    query: { enabled: !!p, refetchInterval: 20_000 },
  });
  if (!r.user?.active) {
    return (
      <section className="card">
        <h2>Weekly allowance</h2>
        <p className="muted">{BUYER ? "Set a weekly USDC limit and every new receipt starts buying." : "Weekly buying opens with the Base mainnet launch. Your receipts and your year fill in from today."}</p>
        <Link className="btn primary" href="/start">{BUYER ? "Set your limit" : "Connect your inbox"}<ArrowRight size={18} aria-hidden="true" /></Link>
      </section>
    );
  }
  const limit = p ? units(String(p.allowance)) : units(String((eoa.data?.[0]?.result as bigint | undefined) ?? 0n));
  const used = p
    ? units(String((sp.data?.[0]?.result as { spend: bigint } | undefined)?.spend ?? 0n))
    : Math.max(0, limit - units(String((eoa.data?.[1]?.result as bigint | undefined) ?? 0n)));
  return (
    <section className="card">
      <h2>This week</h2>
      {(p ? sp.isPending : eoa.isPending) && BUYER ? <Skeleton rows={1} label="Reading your limit from Base" /> : (
        <>
          <p className="figure">{money(used)} <span>of {money(limit)} used</span></p>
          <Meter value={used} max={limit} label="Weekly allowance used" />
          <p className="muted">The contract refuses anything past {money(limit)} in a week. <Link href="/settings#limit">Change it</Link></p>
        </>
      )}
    </section>
  );
}

function Filling({ items, threshold }: { items: Item[]; threshold: number }) {
  const pending = items.filter((i) => i.status === "pending");
  const buckets = [...new Set(pending.map((i) => i.symbol!))].map((symbol) => ({
    symbol, sum: pending.filter((i) => i.symbol === symbol).reduce((s, i) => s + units(i.units), 0),
  }));
  return (
    <section className="card">
      <h2>Filling up</h2>
      {buckets.length === 0 ? (
        <p className="muted">Each receipt sets money aside per company. A buy goes through at {money(threshold)}.</p>
      ) : (
        <ul className="rows">
          {buckets.map((b) => (
            <li key={b.symbol}>
              <Logo name={brandFor(b.symbol)} size={36} />
              <div>
                <b>{company(b.symbol)}</b>
                <Meter value={b.sum} max={threshold} label={company(b.symbol) + " progress to the next buy"} />
              </div>
              <span className="right">{money(b.sum)}<small>of {money(threshold)}</small></span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// the year in one glance, so the page says something before the first buy
function YearTeaser() {
  const year = useR2S().user?.year;
  return (
    <section className="card">
      <div className="card-head"><h2>Your year</h2><Link href="/year">Open</Link></div>
      {year?.merchants.length ? (
        <>
          <p className="figure">{money(year.totalUsd)} <span>across {year.purchases} {year.purchases === 1 ? "receipt" : "receipts"}</span></p>
          <ul className="rows">
            {year.merchants.slice(0, 4).map((m) => (
              <li key={m.merchant}>
                <Logo name={m.merchant} size={36} />
                <div><b>{m.merchant}</b><small>buys {ticker(m.symbol)}</small></div>
                <span className="right">{money(m.totalUsd)}</span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="muted">Connect your inbox and the last twelve months of what you paid these companies appears here.</p>
      )}
    </section>
  );
}

function Portfolio({ prices }: { prices: Prices }) {
  const r = useR2S();
  const h = useHoldings(prices);
  const items = r.user?.items ?? [];
  const anyNav = h.list.some((m) => m.nav);
  return (
    <div className="split home">
      <div className="col">
        <section className="card balance">
          <p className="label">Total owned</p>
          {h.loading ? <Skeleton rows={1} label="Reading your holdings from Base" /> : <Money value={h.total} size="xl" />}
          <p className="muted">
            {h.list.length === 0 ? "Shares held by your wallet on Base" : h.list.length + (h.list.length === 1 ? " company" : " companies") + " in your wallet"}
            {anyNav ? ", priced at Chainlink NAV where Base has a feed" : ""}
          </p>
          {h.failed && <ErrorNote retry={h.reload}>Base did not answer for every holding.</ErrorNote>}
        </section>
        <section className="card">
          <h2>Holdings</h2>
          {h.loading ? <Skeleton /> : h.list.length === 0 ? (
            <Empty title="Your first share lands here">
              <p>Connect an inbox and the next bill you pay starts buying the company behind it.</p>
              <Link className="btn ghost" href="/start">Set up buying</Link>
            </Empty>
          ) : (
            <ul className="rows">
              {h.list.map((m) => (
                <li key={m.symbol}>
                  <Logo name={brandFor(m.symbol)} />
                  <div><b>{company(m.symbol)}</b><small>{ticker(m.symbol)} · {shares(m.held)} sh</small></div>
                  <span className="right">{money(m.value)}<small>{m.nav ? "NAV" : "market"}</small></span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card latest">
          <div className="card-head"><h2>Latest</h2><Link href="/activity">All activity</Link></div>
          {items.length === 0 ? <p className="muted">Receipts show up here as they arrive.</p> : <ul className="slips">{items.slice(0, 2).map((i) => <ReceiptRow key={i.key} i={i} />)}</ul>}
        </section>
      </div>
      <div className="col">
        <Allowance />
        <Filling items={items} threshold={r.user?.settings.threshold ?? 1} />
        <YearTeaser />
      </div>
    </div>
  );
}

export function Home({ prices }: { prices: Prices }) {
  return (
    <Gate title="See what you own">
      <Portfolio prices={prices} />
    </Gate>
  );
}
