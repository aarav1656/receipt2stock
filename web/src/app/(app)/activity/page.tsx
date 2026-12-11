import type { Metadata } from "next";
import { Suspense } from "react";
import { Activity } from "@/components/app/activity";

export const metadata: Metadata = { title: "Activity", description: "Every receipt, how far it got, and the proof behind it." };

export default function Page() {
  return (
    <>
      <header className="page-head">
        <h1>Activity</h1>
        <p>Every receipt, how far it got, and the proof behind it.</p>
      </header>
      <Suspense><Activity /></Suspense>
    </>
  );
}
