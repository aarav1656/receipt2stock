import { BRANDS } from "@/lib/merchants.mjs";
import markets from "../../data/markets.json";

export type Brand = (typeof BRANDS)[number];
export const brandNamed = (name?: string) => BRANDS.find((b) => b.name === name);
export const ticker = (symbol = "") => symbol.replace(/c$/, "");
export const slug = (name: string) => name.toLowerCase().replace(/'/g, "").replace(/[^a-z0-9]+/g, "-");
export const market = (symbol?: string) => markets.buyable.find((m) => m.symbol === symbol);
export const buyable = (symbol: string) => !!market(symbol);

// the listed company behind a ticker, in plain words
const SHORT: Record<string, string> = {
  AMZNc: "Amazon", AAPLc: "Apple", GOOGLc: "Alphabet", METAc: "Meta", MSFTc: "Microsoft", NFLXc: "Netflix", UBERc: "Uber", GAPc: "Gap", LULUc: "Lululemon", PZZAc: "Papa Johns", PTONc: "Peloton", CMGc: "Chipotle", AALc: "American Airlines", LUVc: "Southwest", ULTAc: "Ulta", SBUXc: "Starbucks",
  YUMc: "Yum! Brands", EATc: "Brinker", BROSc: "Dutch Bros", CMCSAc: "Comcast", SONYc: "Sony", SNAPc: "Snap",
};
export const company = (symbol?: string) => SHORT[symbol ?? ""] ?? market(symbol)?.name.replace(/,? (Inc|Corp|Co|Corporation|Company)\.?$/i, "") ?? ticker(symbol);

// one logo file per brand in public/brands; a monogram where the brand publishes no usable icon
const NO_FILE = new Set(["gap"]);
export function Logo({ name, size = 40 }: { name: string; size?: number }) {
  const file = slug(name);
  if (!brandNamed(name) || NO_FILE.has(file)) {
    return <span className="logo mono" style={{ width: size, height: size, fontSize: size * 0.42 }} aria-hidden="true">{name.slice(0, 1)}</span>;
  }
  return <img className="logo" src={`/brands/${file}.png`} alt="" width={size} height={size} />;
}
