import Link from "next/link";
import { ArrowRight, CheckCircle } from "@phosphor-icons/react/dist/ssr";
import { BRANDS } from "@/lib/merchants.mjs";
import { MAX_BUY } from "@/lib/ledger.mjs";
import { MAX_PREMIUM } from "@/lib/market.mjs";
import markets from "../../../data/markets.json";
import { Logo, buyable, company, ticker } from "@/components/brand";
import { day, money } from "@/components/format";
import { prices } from "@/components/server/prices";
import { Calculator } from "@/components/site/calculator";

const WALL = BRANDS.filter((b) => buyable(b.symbol));
const COMPANIES = new Set(WALL.map((b) => b.symbol)).size;
const MAX = money(Number(MAX_BUY) / 1e6, 0);

const RULES: [string, string][] = [
  ["At most " + MAX + " leaves your wallet per buy", "ReceiptBuyer contract"],
  ["At most your weekly limit, revocable any time", "Spend Permission or onchain weekly limit"],
  ["Only listed tokenized stocks can be bought", "ReceiptBuyer contract"],
  ["Shares reach your wallet or the whole buy reverts", "Balance check onchain"],
  ["One receipt buys once", "Receipt id stored onchain"],
  ["A buy costs at most " + MAX_PREMIUM * 100 + "% over the share it tracks", "Agent price check"],
];

const NFLX = markets.buyable.find((m) => m.symbol === "NFLXc")!.address;

// each step shows its own piece of the product
function LimitPiece() {
  return (
    <div className="mini" data-ui>
      <div className="mini-head"><b>Weekly limit</b><span>USDC</span></div>
      <div className="mini-chips">{["$5", "$10", "$25", "$50"].map((n) => <span key={n} data-on={n === "$10"}>{n}</span>)}</div>
      <div className="mini-meter"><i /></div>
      <p>The contract refuses anything past it.</p>
    </div>
  );
}

function InboxPiece() {
  return (
    <div className="mini" data-ui>
      <div className="mini-google"><Logo name="Google" size={20} />Continue with Google</div>
      <ul className="mini-drop">
        {["Netflix", "Uber", "Apple"].map((n) => <li key={n}><Logo name={n} size={28} /><b>{n}</b><span>signed receipt</span></li>)}
      </ul>
    </div>
  );
}

function BoughtPiece() {
  return (
    <div className="mini" data-ui>
      <div className="mini-head"><b>Netflix</b><span>monthly bill</span><Logo name="Netflix" size={24} /></div>
      <div className="mini-track"><i /><i /><i /></div>
      <div className="mini-head"><b>NFLX bought</b><span>in your wallet</span></div>
      <a href={"https://basescan.org/token/" + NFLX} target="_blank" rel="noreferrer">NFLX token on Basescan</a>
    </div>
  );
}

export default async function Landing() {
  const p = await prices();
  const nav = Object.entries(p.by).filter(([, v]) => v.nav).filter(([s]) => ["AAPLc", "AMZNc", "GOOGLc", "MSFTc", "METAc"].includes(s));
  return (
    <main>
      <section className="hero">
        <div className="hero-copy">
          <h1>
            <span className="above">You pay them.</span>
            <span className="below">Now own them.</span>
          </h1>
          <p>Every Netflix, Uber or Amazon receipt buys you a sliver of that company, straight into your own wallet.</p>
          <div className="hero-acts">
            <Link className="btn light lg" href="/start">Connect and start<ArrowRight size={18} aria-hidden="true" /></Link>
            <Link className="btn outline lg" href="/brands">See {WALL.length} brands</Link>
          </div>
          <p className="hero-foot">USDC on Base. Coinbase Tokenized Stocks. Your keys stay yours.</p>
        </div>
        <div className="hero-live">
          <Calculator prices={p} />
          <p className="priced">{p.block ? "Prices read from Base at block " + Number(p.block).toLocaleString("en-US") + " (Chainlink NAV) and the market scan of " + day(Date.parse(p.scannedAt)) + "." : "Prices from the market scan of " + day(Date.parse(p.scannedAt)) + "."}</p>
        </div>
      </section>

      <section className="how" id="how">
        <h2>Set it once. Every bill buys.</h2>
        <div className="fields3">
          <article>
            <h3>Connect your wallet and set a weekly limit</h3>
            <p>The agent can only spend inside that limit, and the chain enforces it.</p>
            <LimitPiece />
          </article>
          <article>
            <h3>Connect your inbox in one tap</h3>
            <p>Gmail connects in one tap, and your last twelve months become your year in companies.</p>
            <InboxPiece />
          </article>
          <article>
            <h3>Pay as you always do</h3>
            <p>The next receipt buys. You do nothing for that purchase, or the one after.</p>
            <BoughtPiece />
          </article>
        </div>
      </section>

      <section className="wall" aria-labelledby="wall-h">
        <h2 id="wall-h">{WALL.length} brands, {COMPANIES} public companies</h2>
        <ul className="logos">
          {WALL.map((b) => (
            <li key={b.name} title={b.name + " buys " + company(b.symbol)}><Logo name={b.name} size={44} /><small>{ticker(b.symbol)}</small><span className="sr">{b.name}</span></li>
          ))}
        </ul>
        <p>Pay the brand, own the listed parent. Whole Foods buys Amazon, YouTube buys Alphabet, Instagram buys Meta. <Link href="/brands">Find the ones you pay</Link></p>
      </section>

      <section className="proof" id="proof">
        <div className="proof-lead">
          <h2>Proof, not trust</h2>
          <p>A receipt buys only when the merchant itself signed it. Every mail carries the merchant&apos;s DKIM signature, checked against the merchant&apos;s published key.</p>
          <dl className="figures">
            <div><dt>Most one buy can spend</dt><dd>{MAX}</dd></div>
            <div><dt>Stocks with a USDC market on Base</dt><dd>{markets.buyable.length}</dd></div>
            <div><dt>Taps per purchase</dt><dd>0</dd></div>
          </dl>
        </div>
        <table>
          <thead><tr><th scope="col">Rule</th><th scope="col">Enforced by</th></tr></thead>
          <tbody>
            {RULES.map(([rule, who]) => <tr key={rule}><th scope="row"><CheckCircle size={20} weight="fill" aria-hidden="true" />{rule}</th><td>{who}</td></tr>)}
          </tbody>
        </table>
        {nav.length > 0 && (
          <div className="nav-live">
            <h3>Read from Base just now</h3>
            <ul>
              {nav.map(([symbol, v]) => <li key={symbol}><span>{company(symbol)}</span> <b>{money(v.usd)}</b></li>)}
            </ul>
            <p>Chainlink NAV per token at block {Number(p.block).toLocaleString("en-US")}.</p>
          </div>
        )}
      </section>

      <section className="close">
        <h2>Your next bill can be your first share.</h2>
        <p>Shares land in your own wallet. The agent never holds them, and you can stop it in one transaction.</p>
        <Link className="btn light lg" href="/start">Connect and start<ArrowRight size={18} aria-hidden="true" /></Link>
      </section>
    </main>
  );
}
