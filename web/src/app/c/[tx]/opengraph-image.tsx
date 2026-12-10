import { ImageResponse } from "next/og";
import { purchase } from "@/lib/card";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ tx: string }> }) {
  const p = await purchase((await params).tx);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#14351f" }}>
        <div style={{ display: "flex", flexDirection: "column", width: 880, padding: 56, background: "#fbf8ef", color: "#1c1a14" }}>
          <div style={{ display: "flex", fontSize: 28, borderBottom: "3px dashed #1c1a14", paddingBottom: 16 }}>RECEIPT2STOCK</div>
          <div style={{ display: "flex", fontSize: 64, lineHeight: 1.15, padding: "36px 0" }}>{p?.line ?? "Receipt2Stock"}</div>
          {p && <div style={{ display: "flex", justifyContent: "space-between", fontSize: 34, borderTop: "3px dashed #1c1a14", paddingTop: 20 }}><span>{p.usdc.toFixed(2)} USDC</span><span>{p.symbol} on Base</span></div>}
        </div>
      </div>
    ),
    size,
  );
}
