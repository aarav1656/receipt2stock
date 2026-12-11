import "server-only";
import { parseAbi, type Address } from "viem";
import { client, navAbi } from "@/lib/chain";
import { navFeeds } from "@/lib/market.mjs";
import { BRANDS } from "@/lib/merchants.mjs";
import markets from "../../../data/markets.json";

export type Price = { usd: number; nav: boolean };
export type Prices = { by: Record<string, Price>; block: string | null; scannedAt: string };

const decimalsAbi = parseAbi(["function decimals() view returns (uint8)"]);
const SYMBOLS = new Set(BRANDS.map((b) => b.symbol));
let cache: { at: number; value: Prices } | null = null;

const fromScan = (): Prices => ({ by: Object.fromEntries(markets.buyable.map((m) => [m.symbol, { usd: m.priceUsd, nav: false }])), block: null, scannedAt: markets.at });

// Chainlink NAV read from Base where a feed exists, the dated market scan for the rest.
async function read(): Promise<Prices> {
  const out = fromScan();
  const feeds = (await navFeeds()) as Map<string, Address>;
  const wanted = markets.buyable.filter((m) => SYMBOLS.has(m.symbol)).map((m) => ({ symbol: m.symbol, feed: feeds.get(m.address.toLowerCase()) })).filter((x): x is { symbol: string; feed: Address } => !!x.feed);
  const [block, rounds] = await Promise.all([
    client.getBlockNumber(),
    Promise.all(wanted.map(({ feed }) => Promise.all([
      client.readContract({ address: feed, abi: navAbi, functionName: "latestRoundData" }),
      client.readContract({ address: feed, abi: decimalsAbi, functionName: "decimals" }),
    ]).catch(() => null))),
  ]);
  rounds.forEach((r, i) => {
    if (r && r[0][1] > 0n) out.by[wanted[i].symbol] = { usd: Number(r[0][1]) / 10 ** r[1], nav: true };
  });
  return { ...out, block: String(block) };
}

export async function prices(): Promise<Prices> {
  if (cache && Date.now() - cache.at < 60_000) return cache.value;
  const value = await Promise.race([read(), new Promise<never>((_, no) => setTimeout(() => no(new Error("slow")), 4000))]).catch(() => null);
  if (!value) return cache?.value ?? fromScan();
  cache = { at: Date.now(), value };
  return value;
}
