"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useR2S } from "./account";
import { Empty, Gate, ReceiptRow, SOURCES, STATUSES } from "./ui";

const SOURCE_FILTERS = ["inbox", "email", "wallet", "photo"];
const STATUS_FILTERS = ["pending", "bought", "history", "cancelled", "skipped", "info"];

function Feed() {
  const r = useR2S();
  const params = useSearchParams();
  const router = useRouter();
  const source = params.get("source") ?? "";
  const status = params.get("status") ?? "";
  const items = r.user?.items ?? [];
  const shown = items.filter((i) => (!source || i.source === source || (source === "inbox" && i.source === "gmail")) && (!status || i.status === status));
  const set = (name: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    router.replace("/activity" + (next.size ? "?" + next : ""), { scroll: false });
  };
  const chips = (name: string, current: string, values: string[], labels: Record<string, string>) => (
    <div className="chips" role="group" aria-label={"Filter by " + name}>
      {["", ...values].map((v) => (
        <button key={v} className="chip" aria-pressed={current === v} onClick={() => set(name, v)}>{v ? labels[v] : name === "source" ? "All sources" : "Any status"}</button>
      ))}
    </div>
  );
  return (
    <section className="card feed">
      {chips("source", source, SOURCE_FILTERS, SOURCES)}
      {chips("status", status, STATUS_FILTERS, STATUSES)}
      {items.length === 0 ? (
        <Empty title="No receipts yet">
          <p>Connect your inbox once and receipts from companies you pay appear here by themselves.</p>
          <Link className="btn primary" href="/start">Connect your inbox</Link>
        </Empty>
      ) : shown.length === 0 ? (
        <Empty title="Nothing matches these filters">
          <button className="btn ghost" onClick={() => router.replace("/activity")}>Clear filters</button>
        </Empty>
      ) : (
        <ul className="slips" aria-live="polite">{shown.map((i) => <ReceiptRow key={i.key} i={i} />)}</ul>
      )}
    </section>
  );
}

export function Activity() {
  return (
    <Gate title="See every receipt">
      <Feed />
    </Gate>
  );
}
