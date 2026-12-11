import { ImageResponse } from "next/og";
import { purchase } from "@/lib/card";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ tx: string }> }) {
  const p = await purchase((await params).tx);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#1f3ae0" }}>
        <div style={{ display: "flex", flexDirection: "column", width: 960, padding: 64, background: "#ffffff", color: "#0e1221", borderRadius: 20 }}>
          <div style={{ display: "flex", fontSize: 30, color: "#1f3ae0" }}>Receipt2Stock</div>
          <div style={{ display: "flex", fontSize: 68, lineHeight: 1.1, padding: "36px 0" }}>{p?.line ?? "Own the companies you already pay"}</div>
          {p && <div style={{ display: "flex", justifyContent: "space-between", fontSize: 34, color: "#454b61" }}><span>{p.usdc.toFixed(2)} USDC</span><span>{p.symbol} on Base</span></div>}
        </div>
      </div>
    ),
    size,
  );
}
