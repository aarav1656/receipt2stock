import { ImageResponse } from "next/og";

export const alt = "You pay them. Now own them. Receipts buy the company's stock.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const ROWS = [["Netflix", "NFLX"], ["Uber", "UBER"], ["Amazon", "AMZN"]];

export default function Image() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#f4f5f8", color: "#0e1221" }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "flex-end", height: 315, padding: "0 72px 20px" }}>
          <div style={{ display: "flex", fontSize: 30, color: "#1f3ae0", paddingBottom: 40 }}>Receipt2Stock</div>
          <div style={{ display: "flex", fontSize: 100, letterSpacing: -3 }}>You pay them.</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", height: 315, padding: "10px 72px", background: "#1f3ae0", color: "#ffffff" }}>
          <div style={{ display: "flex", fontSize: 100, letterSpacing: -3 }}>Now own them.</div>
          <div style={{ display: "flex", gap: 20, paddingTop: 36 }}>
            {ROWS.map(([paid, stock]) => (
              <div key={stock} style={{ display: "flex", fontSize: 30, padding: "14px 24px", background: "#ffffff", color: "#0e1221", borderRadius: 999 }}>{paid} buys {stock}</div>
            ))}
          </div>
        </div>
      </div>
    ),
    size,
  );
}
