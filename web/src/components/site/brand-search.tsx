"use client";
import { useState } from "react";
import { MagnifyingGlass } from "@phosphor-icons/react";
import { Logo, ticker } from "@/components/brand";

export type Group = { symbol: string; company: string; price?: number; buyable: boolean; brands: { name: string; domain: string }[] };

export function BrandSearch({ groups }: { groups: Group[] }) {
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const shown = needle
    ? groups.filter((g) => [g.company, ticker(g.symbol), ...g.brands.flatMap((b) => [b.name, b.domain])].some((s) => s.toLowerCase().includes(needle)))
    : groups;
  return (
    <>
      <label className="search">
        <MagnifyingGlass size={22} aria-hidden="true" />
        <input type="search" placeholder="Search a brand or company" aria-label="Search a brand or company" value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      {shown.length === 0 ? (
        <div className="empty">
          <h2>No supported brand matches "{q}"</h2>
          <p>Try the company that owns it, or the domain on the receipt.</p>
          <button className="btn ghost" onClick={() => setQ("")}>Show all brands</button>
        </div>
      ) : (
        <ul className="groups" aria-live="polite">
          {shown.map((g) => (
            <li key={g.symbol} data-many={g.brands.length > 1}>
              <div className="group-head">
                <h2>{g.company}</h2>
                <span>{ticker(g.symbol)}{g.price ? " · $" + g.price.toFixed(2) : ""}</span>
              </div>
              <ul>
                {g.brands.map((b) => (
                  <li key={b.name}>
                    <Logo name={b.name} size={36} />
                    <span>{b.name}<small>{b.domain}</small></span>
                  </li>
                ))}
              </ul>
              {!g.buyable && <p className="muted">Counts in your year. Buys when a USDC market opens.</p>}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
