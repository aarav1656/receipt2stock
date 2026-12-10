import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { purchase } from "@/lib/card";

type Props = { params: Promise<{ tx: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await purchase((await params).tx);
  return p ? { title: p.line, description: "A receipt that bought stock, on Base.", twitter: { card: "summary_large_image" } } : {};
}

export default async function Card({ params }: Props) {
  const p = await purchase((await params).tx);
  if (!p) notFound();
  const share = `https://x.com/intent/post?text=${encodeURIComponent(p.line + " @buildonbase")}`;
  return (
    <main>
      <section className="paper print">
        <h2>{p.line}</h2>
        <dl>
          <div><dt>Spent</dt><dd>{p.usdc.toFixed(2)} USDC</dd></div>
          <div className="total"><dt>{p.symbol}</dt><dd>{p.sh} sh</dd></div>
        </dl>
        <p><a href={`https://basescan.org/tx/${p.tx}`}>Verify on Basescan</a> · <a href={share}>Post on X</a> · <a href="/">Turn your receipt into stock</a></p>
      </section>
      <footer>Tokenized stocks give economic exposure, not voting or company rights. Not offered to US persons.</footer>
    </main>
  );
}
