import Link from "next/link";
import "./site.css";

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="site-top">
        <Link href="/" className="wordmark"><span className="mark" aria-hidden="true" />Receipt2Stock</Link>
        <nav aria-label="Site">
          <Link href="/#how">How it works</Link>
          <Link href="/brands">Brands</Link>
          <Link href="/#proof">Proof</Link>
        </nav>
        <Link href="/start" className="btn primary sm">Launch app</Link>
      </header>
      {children}
      <footer className="site-foot">
        <p className="foot-name" aria-hidden="true">Receipt2Stock</p>
        <div className="foot-row">
          <nav aria-label="Footer">
            <Link href="/start">Get started</Link>
            <Link href="/brands">Supported brands</Link>
            <Link href="/activity">Activity</Link>
            <Link href="/privacy">Privacy</Link>
            <a href="https://github.com/aarav1656/receipt2stock" target="_blank" rel="noreferrer">Source code</a>
          </nav>
          <p>Tokenized stocks give economic exposure, not voting or company rights. Not offered to US persons. Not investment advice.</p>
        </div>
      </footer>
    </>
  );
}
