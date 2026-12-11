import { NextResponse } from "next/server";
import { BRANDS } from "@/lib/merchants.mjs";
import markets from "../../../../data/markets.json";

// the listed company behind a stock, from the market scan
const parents = new Map(markets.buyable.map((m) => [m.symbol, m.name.replace(/,? (Inc|Corp|Co|Corporation|Company|Ltd|plc)\.?$/i, "")]));

export function GET() {
  return NextResponse.json({
    brands: BRANDS.map(({ name, symbol, domains }) => ({ name, symbol, domains, parent: parents.get(symbol) ?? symbol.replace(/c$/, ""), buyable: parents.has(symbol) })),
  });
}
