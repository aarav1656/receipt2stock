import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Logo, company } from "@/components/brand";
import { purchase } from "@/lib/card";
import { BRANDS } from "@/lib/merchants.mjs";

type Props = { params: Promise<{ tx: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await purchase((await params).tx);
  return p ? { title: p.line, description: "A receipt that bought stock, on Base.", twitter: { card: "summary_large_image" } } : {};
}

export default async function Card({ params }: Props) {
  const p = await purchase((await params).tx);
  if (!p) notFound();
  const share = `https://x.com/intent/post?text=${encodeURIComponent(p.line + " @buildonbase")}`;
  const brand = BRANDS.find((b) => b.symbol === p.symbol)?.name ?? p.memo;
  return (
    <main className="page narrow">
      <section className="bought">
        <Logo name={brand} size={64} />
        <h1>{p.line}</h1>
        <dl>
          <div><dt>Spent</dt><dd>{p.usdc.toFixed(2)} USDC</dd></div>
          <div><dt>Received</dt><dd>{p.sh} sh of {company(p.symbol)}</dd></div>
        </dl>
        <p className="stamp" aria-hidden="true">Owned</p>
      </section>
      <div className="bought-acts">
        <a className="btn primary" href={share} target="_blank" rel="noreferrer">Post on X</a>
        <a className="btn ghost" href={`https://basescan.org/tx/${p.tx}`} target="_blank" rel="noreferrer">Verify on Basescan</a>
        <Link className="btn link" href="/start">Turn your receipt into stock</Link>
      </div>
    </main>
  );
}
