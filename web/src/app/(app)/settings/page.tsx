import type { Metadata } from "next";
import { Settings } from "@/components/app/settings";

export const metadata: Metadata = { title: "Settings", description: "Your inboxes, forwarding address, wallet payments and weekly limit." };

export default function Page() {
  return (
    <>
      <header className="page-head">
        <h1>Settings</h1>
        <p>Where receipts come from and how much the agent may spend.</p>
      </header>
      <Settings />
    </>
  );
}
