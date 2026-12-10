// KyberSwap aggregator route on Base: finds whatever liquidity a stock token has (Aerodrome Slipstream, FermiSwap, Uniswap).
export const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
export const ROUTER = "0x6131B5fae19EA4f9D964eAc0408E4408b66337b5";
const KYBER = "https://aggregator-api.kyberswap.com/base/api/v1";
const HEADERS = { "x-client-id": "receipt2stock", "content-type": "application/json" };

async function call(url, init) {
  for (let i = 0; ; i++) {
    const r = await fetch(url, { ...init, headers: HEADERS, cache: "no-store" });
    if (r.status === 429 && i < 4) {
      await new Promise((f) => setTimeout(f, 1000 * 2 ** i));
      continue;
    }
    return r.json();
  }
}

// null when no liquidity source can fill the order
export async function quote(tokenOut, usdcIn) {
  const d = await call(`${KYBER}/routes?tokenIn=${USDC}&tokenOut=${tokenOut}&amountIn=${usdcIn}`);
  if ([4008, 4010, 4011].includes(d.code) || /token not found/i.test(d.message)) return null;
  if (d.code !== 0) throw new Error(`quote failed: ${d.message}`);
  if (d.data.routerAddress.toLowerCase() !== ROUTER.toLowerCase()) throw new Error("unexpected router " + d.data.routerAddress);
  // When a maker stops quoting, a dust pool can be the only route left and fills at any price at all.
  // KyberSwap values both sides, so a route that loses more than 5% in value is no route.
  const { amountInUsd, amountOutUsd } = d.data.routeSummary;
  if (!(Number(amountOutUsd) >= Number(amountInUsd) * 0.95)) return null;
  return { amountOut: BigInt(d.data.routeSummary.amountOut), summary: d.data.routeSummary };
}

export async function swapCalldata(summary, sender, recipient, slippageBps = 100) {
  const d = await call(`${KYBER}/route/build`, {
    method: "POST",
    body: JSON.stringify({ routeSummary: summary, sender, recipient, slippageTolerance: slippageBps }),
  });
  if (d.code !== 0) throw new Error(`route build failed: ${d.message}`);
  return d.data.data;
}
