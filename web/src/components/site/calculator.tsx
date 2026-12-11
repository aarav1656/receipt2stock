"use client";
import Link from "next/link";
import { useState } from "react";
import { ArrowRight } from "@phosphor-icons/react";
import { Logo, brandNamed, ticker } from "@/components/brand";
import { money, shares } from "@/components/format";
import type { Prices } from "@/components/server/prices";

const CHOICES = ["Netflix", "Uber", "Amazon", "Apple", "YouTube", "Microsoft", "DoorDash", "Starbucks"];
const AMOUNTS = [1, 2, 3, 5];

// the receipt that turns into ownership: pick what you pay, read what you own after a year
export function Calculator({ prices }: { prices: Prices }) {
  const [picked, setPicked] = useState(["Netflix", "Uber", "Amazon"]);
  const [each, setEach] = useState(2);
  const lines = CHOICES.filter((n) => picked.includes(n)).map((name) => {
    const symbol = brandNamed(name)!.symbol;
    const price = prices.by[symbol];
    return { name, symbol, price, held: price ? (each * 12) / price.usd : 0 };
  });
  const year = each * 12 * lines.length;
  return (
    <div className="receipt" data-ui>
      <fieldset>
        <legend>What do you pay for?</legend>
        <div className="picks">
          {CHOICES.map((name) => (
            <button key={name} type="button" className="pick" aria-pressed={picked.includes(name)} onClick={() => setPicked(picked.includes(name) ? picked.filter((p) => p !== name) : [...picked, name])}>
              <Logo name={name} size={28} />
              <span>{name}</span>
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="each">
        <legend>Into stock from each monthly bill</legend>
        <div className="seg">
          {AMOUNTS.map((a) => <button key={a} type="button" aria-pressed={each === a} onClick={() => setEach(a)}>${a}</button>)}
        </div>
      </fieldset>
      <div className="tape" aria-live="polite">
        {lines.length === 0 && <p className="tape-empty">Pick a company above and its share prints here.</p>}
        <ul>
          {lines.map((l) => (
            <li key={l.name}>
              <span>{l.name}<small>{ticker(l.symbol)} at {l.price ? money(l.price.usd) : "no price"}</small></span>
              <b>{shares(l.held)} sh</b>
            </li>
          ))}
        </ul>
        <div className="tape-total">
          <span>Yours after a year</span>
          <b>{money(year)} <small>in stock</small></b>
        </div>
        {lines.length > 0 && <p className="stamp" aria-hidden="true">Owned</p>}
      </div>
      <Link className="btn primary lg" href="/start">Connect and start<ArrowRight size={18} aria-hidden="true" /></Link>
    </div>
  );
}
