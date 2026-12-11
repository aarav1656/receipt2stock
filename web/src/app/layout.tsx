import type { Metadata, Viewport } from "next";
import { Mona_Sans } from "next/font/google";
import "./globals.css";

const mona = Mona_Sans({ subsets: ["latin"], axes: ["wdth"], variable: "--font" });

// never cached by a CDN in front: every visit passes the country check, and a deploy shows at once
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "https://receipt2stock-production.up.railway.app"),
  title: { default: "Receipt2Stock: own the companies you already pay", template: "%s | Receipt2Stock" },
  description: "Every Netflix, Uber or Amazon receipt buys that company's stock with USDC on Base, into your own wallet.",
  twitter: { card: "summary_large_image" },
};
export const viewport: Viewport = { themeColor: "#f4f5f8" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={mona.variable}>
      <body>{children}</body>
    </html>
  );
}
