import type { Metadata } from "next";
import { Subscriptions } from "@/components/app/subscriptions";
import { prices } from "@/components/server/prices";

export const metadata: Metadata = { title: "Subscriptions", description: "What your repeating bills buy you each month and year." };

export default async function Page() {
  return (
    <>
      <header className="page-head">
        <h1>Subscriptions</h1>
        <p>What your repeating bills buy you each month and each year.</p>
      </header>
      <Subscriptions prices={await prices()} />
    </>
  );
}
