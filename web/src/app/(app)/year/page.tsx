import type { Metadata } from "next";
import { YearView } from "@/components/app/year";

export const metadata: Metadata = { title: "Your year in companies", description: "What you paid each company over the last twelve months, from receipts they signed." };

export default function Page() {
  return (
    <>
      <header className="page-head">
        <h1>Your year in companies</h1>
        <p>What you paid each company in the last twelve months, from receipts they signed.</p>
      </header>
      <YearView />
    </>
  );
}
