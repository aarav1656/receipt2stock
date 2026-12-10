// Pool depth scan for every Coinbase tokenized stock on Base, at one pinned block. Writes data/markets.json.
// Run: npm run scan   (BASE_RPC_URL optional)
import { writeFileSync, mkdirSync } from "node:fs";
import { createPublicClient, http, parseAbi, zeroAddress } from "viem";
import { base } from "viem/chains";

const API = "https://api.coinbase.com/v1/tokenized-stocks";
const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const METAQUOTER = "0x1dDfeC5058180C207F55BB77D95AcDd0d8227868";
const UNI_QUOTER = "0x3d4e44Eb1374240CE5F1B871ab261CD16335B76a";
const SLIPSTREAM = [
  "0x9CB220581b91b0C83223012FE69688b92aD07a76",
  "0x5e7BB104d84c7CB9B682AaC2F3d509f5F406809A",
  "0xaDe65c38CD4849aDBA595a4323a8C7DdfE89716a",
  "0xf8f2eB4940CFE7d13603DDDD87f123820Fc061Ef",
];
const UNI_V3 = "0x33128a8fC17869897dcE68Ed026d694621f6FDfD";
const abi = parseAbi([
  "function tickSpacings() view returns (int24[])",
  "function getPool(address,address,int24) view returns (address)",
  "function balanceOf(address) view returns (uint256)",
  "function latestRoundData() view returns (uint80,int256,uint256,uint256,uint80)",
  "function liquidity() view returns (uint128)",
]);
const uniAbi = parseAbi([
  "function getPool(address,address,uint24) view returns (address)",
  "function quoteExactInputSingle((address tokenIn,address tokenOut,uint256 amountIn,uint24 fee,uint160 sqrtPriceLimitX96)) returns (uint256,uint160,uint32,uint256)",
]);
const metaAbi = parseAbi(["function quote(address pool,address tokenIn,uint256 amountIn,uint160 limit) returns (uint256,uint160,uint32,uint256)"]);

const rpc = process.env.BASE_RPC_URL ?? "https://base-rpc.publicnode.com";
const client = createPublicClient({ chain: base, transport: http(rpc, { retryCount: 6, retryDelay: 700, timeout: 60_000 }), batch: { multicall: { batchSize: 4096, wait: 10 } } });

async function tokens() {
  const all = [];
  let page = "";
  do {
    const r = await fetch(API + (page ? "?page_token=" + page : ""));
    if (!r.ok) throw new Error("token list " + r.status);
    const d = await r.json();
    all.push(...d.tokens);
    page = d.next_page_token;
  } while (page);
  return all;
}

const [list, navs, blockNumber] = await Promise.all([tokens(), fetch(API + "/nav-feeds").then((r) => r.json()), client.getBlockNumber()]);
const feeds = new Map(navs.nav_feeds.map((f) => [f.contract_address.toLowerCase(), f.nav_feed_address]));
const read = (c) => client.readContract({ ...c, blockNumber });
const spacings = await Promise.all(SLIPSTREAM.map((f) => read({ address: f, abi, functionName: "tickSpacings" })));

const rows = [];
for (let i = 0; i < list.length; i += 20) {
  rows.push(...(await Promise.all(list.slice(i, i + 20).map(scan))));
  process.stderr.write(`\rscanned ${rows.length}/${list.length}`);
}

async function scan(t) {
  const stock = t.contract_address;
  const found = await Promise.all([
    ...SLIPSTREAM.flatMap((factory, i) =>
      spacings[i].map(async (s) => ({ venue: "slipstream", factory, param: s, pool: await read({ address: factory, abi, functionName: "getPool", args: [USDC, stock, s] }) })),
    ),
    ...[100, 500, 3000, 10000].map(async (fee) => ({ venue: "uniswap-v3", factory: UNI_V3, param: fee, pool: await read({ address: UNI_V3, abi: uniAbi, functionName: "getPool", args: [USDC, stock, fee] }) })),
  ]);
  const pools = await Promise.all(
    found.filter((p) => p.pool !== zeroAddress).map(async (p) => {
      const [usdc, tok, liquidity] = await Promise.all([
        read({ address: USDC, abi, functionName: "balanceOf", args: [p.pool] }),
        read({ address: stock, abi, functionName: "balanceOf", args: [p.pool] }),
        read({ address: p.pool, abi, functionName: "liquidity" }),
      ]);
      const quotes = {};
      for (const usd of [5, 500]) {
        quotes[usd] = await quote(p, stock, BigInt(usd) * 1_000_000n);
      }
      return { ...p, usdc: Number(usdc) / 1e6, tokens: Number(tok) / 10 ** t.decimals, liquidity: String(liquidity), out5: quotes[5], out500: quotes[500] };
    }),
  );
  const feed = feeds.get(stock.toLowerCase()) ?? null;
  let nav = null;
  if (feed) nav = Number((await read({ address: feed, abi, functionName: "latestRoundData" }))[1]) / 1e8;
  return { symbol: t.symbol, name: t.name, stock, decimals: t.decimals, multiplier: t.multiplier, feed, nav, pools };
}

async function quote(p, stock, amountIn) {
  const call =
    p.venue === "uniswap-v3"
      ? { address: UNI_QUOTER, abi: uniAbi, functionName: "quoteExactInputSingle", args: [{ tokenIn: USDC, tokenOut: stock, amountIn, fee: p.param, sqrtPriceLimitX96: 0n }] }
      : { address: METAQUOTER, abi: metaAbi, functionName: "quote", args: [p.pool, USDC, amountIn, 0n] };
  try {
    const { result } = await client.simulateContract({ ...call, blockNumber });
    return String(result[0]);
  } catch {
    return null;
  }
}

mkdirSync(new URL("../data", import.meta.url), { recursive: true });
writeFileSync(new URL("../data/markets.json", import.meta.url), JSON.stringify({ block: Number(blockNumber), tokens: rows }, null, 1));
const withPool = rows.filter((r) => r.pools.length);
console.log(`\nblock ${blockNumber}: ${list.length} tokens, ${withPool.length} with a USDC pool, ${feeds.size} NAV feeds`);
