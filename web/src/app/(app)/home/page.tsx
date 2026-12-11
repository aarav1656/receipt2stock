import type { Metadata } from "next";
import { Home } from "@/components/app/home";
import { prices } from "@/components/server/prices";

export const metadata: Metadata = { title: "Home", description: "What you own, what is filling up, and your latest receipts." };

export default async function Page() {
  return (
    <>
      <header className="page-head">
        <h1>Home</h1>
        <p>What your bills have bought you.</p>
      </header>
      <Home prices={await prices()} />
    </>
  );
}
