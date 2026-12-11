"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode } from "react";
import { useBlockNumber } from "wagmi";
import { CalendarStar, GearSix, House, ListBullets, Repeat, SignOut } from "@phosphor-icons/react";
import { short } from "@/components/format";
import { useR2S } from "./account";

const NAV = [
  { href: "/home", label: "Home", Icon: House },
  { href: "/activity", label: "Activity", Icon: ListBullets },
  { href: "/year", label: "Year", Icon: CalendarStar },
  { href: "/subscriptions", label: "Subscriptions", short: "Bills", Icon: Repeat },
  { href: "/settings", label: "Settings", Icon: GearSix },
];

export const Wordmark = () => (
  <span className="wordmark">
    <span className="mark" aria-hidden="true" />
    Receipt2Stock
  </span>
);

function Network() {
  const { data } = useBlockNumber({ chainId: 8453, query: { refetchInterval: 12_000 } });
  return (
    <span className="netchip" title="Latest block read from Base">
      <i data-live={!!data} aria-hidden="true" />
      Base{data ? <span className="netblock">{data.toLocaleString("en-US")}</span> : null}
    </span>
  );
}

function Account() {
  const r = useR2S();
  if (!r.address) return <Link className="btn primary sm" href="/start">Connect wallet</Link>;
  return (
    <button className="btn ghost sm account" onClick={r.signOut} aria-label={"Disconnect " + short(r.address)}>
      {short(r.address)}
      <SignOut size={16} aria-hidden="true" />
    </button>
  );
}

export function Chrome({ children }: { children: ReactNode }) {
  const path = usePathname();
  const focused = path === "/start";
  const links = NAV.map(({ href, label, short: brief, Icon }) => (
    <Link key={href} href={href} aria-current={path === href ? "page" : undefined}>
      <Icon size={22} weight={path === href ? "fill" : "regular"} aria-hidden="true" />
      <span className="long">{label}</span>
      <span className="brief">{brief ?? label}</span>
    </Link>
  ));
  return (
    <div className={focused ? "app focused" : "app"}>
      <header className="app-top">
        <Link href="/" aria-label="Receipt2Stock home page"><Wordmark /></Link>
        <div className="app-top-end">
          <Network />
          <Account />
        </div>
      </header>
      {!focused && (
        <aside className="side">
          <Link href="/" aria-label="Receipt2Stock home page"><Wordmark /></Link>
          <nav aria-label="App">{links}</nav>
          <div className="side-end">
            <Link className="side-brands" href="/brands">Browse brands</Link>
            <Network />
            <Account />
          </div>
        </aside>
      )}
      <main className="app-main">{children}</main>
      {!focused && <nav className="tabbar" aria-label="App">{links}</nav>}
    </div>
  );
}
