import type { Metadata } from "next";
import { BRANDS } from "@/lib/merchants.mjs";
import { buyable, company } from "@/components/brand";
import { prices } from "@/components/server/prices";
import { BrandSearch, type Group } from "@/components/site/brand-search";

export const metadata: Metadata = { title: "Supported brands", description: "Every brand whose receipt buys stock, and the listed company it buys." };

export default async function Brands() {
  const p = await prices();
  const groups: Group[] = [...new Set(BRANDS.map((b) => b.symbol))].map((symbol) => ({
    symbol,
    company: company(symbol),
    price: p.by[symbol]?.usd,
    buyable: buyable(symbol),
    brands: BRANDS.filter((b) => b.symbol === symbol).map((b) => ({ name: b.name, domain: b.domains[0] })),
  })).sort((a, b) => b.brands.length - a.brands.length);
  return (
    <main className="page">
      <header className="page-head">
        <h1>Every brand, and what it buys</h1>
        <p>{BRANDS.length} brands across {groups.length} listed companies. A receipt from any of them counts.</p>
      </header>
      <BrandSearch groups={groups} />
    </main>
  );
}
