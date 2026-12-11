import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Privacy", description: "What Receipt2Stock reads from your inbox, what it stores, and how to remove it." };

export default function Privacy() {
  return (
    <main className="page narrow prose">
      <h1>Privacy</h1>
      <p>Receipt2Stock turns purchase receipts into stock in the company you paid. This page says what it reads, what it keeps and how to remove it.</p>

      <h2>What it reads</h2>
      <p>Connecting Gmail grants one permission, read-only access (gmail.readonly). It cannot send, change or delete mail. The app searches only mail from the merchant sender domains listed on <Link href="/brands">supported brands</Link>, with receipt, order or refund words in the subject. Each of those messages is checked for the merchant&apos;s DKIM signature in memory.</p>

      <h2>What it stores</h2>
      <ul>
        <li>For each receipt: merchant, total, currency, order key, sent time and plan name.</li>
        <li>Your wallet address, your settings and the purchases made for you.</li>
        <li>Your Google refresh token, encrypted with AES-256-GCM.</li>
      </ul>
      <p>Message bodies are never stored. After you connect, a subject line is kept only for a receipt with no readable total, or a refund notice with no matching purchase, so you can recognise it in your activity. Other subjects are never stored.</p>

      <h2>Removing access</h2>
      <p>Disconnect in <Link href="/settings">settings</Link> revokes access at Google and deletes the token. You can also remove access at any time from your Google account permissions.</p>

      <h2>What it never does</h2>
      <p>Your data is not sold or shared, is not used for advertising and is not used to train models.</p>

      <h2>Google user data</h2>
      <p>Receipt2Stock&apos;s use of information received from Google APIs adheres to the <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">Google API Services User Data Policy</a>, including the Limited Use requirements.</p>
    </main>
  );
}
