import type { Metadata } from "next";
import Link from "next/link";
import { mode } from "@/lib/inbox.mjs";

export const metadata: Metadata = { title: "Privacy", description: "What Receipt2Stock reads from your inbox, what it stores, and how to remove it." };

export default function Privacy() {
  return (
    <main className="page narrow prose">
      <h1>Privacy</h1>
      <p>Receipt2Stock turns purchase receipts into stock in the company you paid. This page says what it reads, what it keeps and how to remove it.</p>

      <h2>What it reads</h2>
      <p>
        {mode() === "composio"
          ? "Connecting Gmail goes through Composio, a connection service. Google's sign in screen names Composio and lists its mail permission. Receipt2Stock uses it only to list and read receipts, and never sends, changes or deletes mail."
          : "Connecting Gmail grants one permission, read only access (gmail.readonly)."}
        {" "}The app searches only mail from the merchant sender domains listed on <Link href="/brands">supported brands</Link>, with receipt, order or refund words in the subject. Each of those messages is checked for the merchant&apos;s DKIM signature in memory.
      </p>

      <h2>What it stores</h2>
      <ul>
        <li>For each receipt: merchant, total, currency, order key, sent time and plan name.</li>
        <li>Your wallet address, your settings and the purchases made for you.</li>
        <li>{mode() === "composio" ? "The id of your connection at Composio, which holds the Google token." : "Your Google refresh token, encrypted with AES-256-GCM."}</li>
      </ul>
      <p>Message bodies and subjects of anything else are never stored.</p>

      <h2>Removing access</h2>
      <p>Disconnect in <Link href="/settings">settings</Link> {mode() === "composio" ? "deletes the connection and its token" : "revokes access at Google and deletes the token"}. You can also remove access at any time from your Google account permissions.</p>

      <h2>What it never does</h2>
      <p>Your data is not sold or shared, is not used for advertising and is not used to train models.</p>

      <h2>Google user data</h2>
      <p>Receipt2Stock&apos;s use of information received from Google APIs adheres to the <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">Google API Services User Data Policy</a>, including the Limited Use requirements.</p>
    </main>
  );
}
