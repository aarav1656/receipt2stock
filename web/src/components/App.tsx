"use client";
import { useEffect, useState } from "react";
import { useAccount, useConnect, useDisconnect, useReadContracts, useSignMessage, useWriteContract } from "wagmi";
import { requestSpendPermission } from "@base-org/account/spend-permission";
import { spendPermissionManagerAbi, spendPermissionManagerAddress } from "@/lib/spm";
import { BUYER, DATA_SUFFIX, USDC, stockAbi } from "@/lib/chain";
import { sessionMessage } from "@/lib/session-message.mjs";
import markets from "../../data/markets.json";
import type { Permission, handleReceipt } from "@/lib/buy";

type Result = Awaited<ReturnType<typeof handleReceipt>>;
type Grant = { session: string; permission: Permission; signature: `0x${string}`; weekly: number };

const key = (a: string) => "receipt2stock:" + a.toLowerCase();
const shares = (n: number) => n.toFixed(n < 0.001 ? 6 : 4);

export function App() {
  const { address, connector } = useAccount();
  const { connectors, connect, isPending: connecting } = useConnect();
  const { disconnect } = useDisconnect();
  const { signMessageAsync } = useSignMessage();
  const { writeContractAsync } = useWriteContract();
  const [grant, setGrant] = useState<Grant | null>(null);
  const [weekly, setWeekly] = useState(10);
  const [pct, setPct] = useState(10);
  const [cap, setCap] = useState(5);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    const saved = address ? localStorage.getItem(key(address)) : null;
    setGrant(saved ? (JSON.parse(saved) as Grant) : null);
  }, [address]);

  const holdings = useReadContracts({
    contracts: markets.buyable.map((m) => ({ address: m.address as `0x${string}`, abi: stockAbi, functionName: "balanceOfUI", args: [address!] }) as const),
    query: { enabled: !!address },
  });
  const owned = markets.buyable
    .map((m, i) => ({ ...m, held: Number((holdings.data?.[i]?.result as bigint | undefined) ?? 0n) / 10 ** m.decimals }))
    .filter((m) => m.held > 0);

  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message.split("\n")[0]);
    }
    setBusy("");
  }

  const authorize = () =>
    run("Waiting for your wallet", async () => {
      if (!address || !connector || !BUYER) return;
      const expires = Date.now() + 30 * 86_400_000;
      const signed = await signMessageAsync({ message: sessionMessage(window.location.host, address, expires) });
      const r = await fetch("/api/session", { method: "POST", body: JSON.stringify({ account: address, expires, signature: signed }) });
      const { session, error } = await r.json();
      if (!session) throw new Error(error);
      const provider = (await connector.getProvider()) as Parameters<typeof requestSpendPermission>[0]["provider"];
      const sp = await requestSpendPermission({
        provider, account: address, spender: BUYER, token: USDC, chainId: 8453,
        allowance: BigInt(Math.round(weekly * 1e6)), periodInDays: 7,
      });
      const next: Grant = { session, weekly, signature: sp.signature as `0x${string}`, permission: sp.permission as Permission };
      localStorage.setItem(key(address), JSON.stringify(next));
      setGrant(next);
    });

  const revoke = () =>
    run("Revoking", async () => {
      if (!address || !grant) return;
      const p = grant.permission;
      await writeContractAsync({
        address: spendPermissionManagerAddress, abi: spendPermissionManagerAbi, functionName: "revoke",
        args: [{ ...p, allowance: BigInt(p.allowance), salt: BigInt(p.salt) }], dataSuffix: DATA_SUFFIX,
      });
      localStorage.removeItem(key(address));
      setGrant(null);
    });

  const send = (input: { image?: string; text?: string }) =>
    run(grant ? "Reading, then buying" : "Reading your receipt", async () => {
      setResult(null);
      const r = await fetch("/api/receipt", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...input, pct, cap, ...(grant && { session: grant.session, permission: grant.permission, signature: grant.signature }) }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error);
      setResult(data);
      void holdings.refetch();
    });

  const upload = async (file?: File) => {
    if (file) void send({ image: await shrink(file) });
  };

  return (
    <main>
      <header>
        <strong className="brand">Receipt2Stock</strong>
        {address ? (
          <button className="link" onClick={() => disconnect()}>{address.slice(0, 6)}…{address.slice(-4)} · sign out</button>
        ) : (
          <button className="link" disabled={connecting} onClick={() => connect({ connector: connectors[0] })}>Sign in with Base</button>
        )}
      </header>

      <h1>Your coffee receipt buys <em>the coffee company.</em></h1>
      <p className="lede">Snap any receipt. The agent finds the listed parent company and buys its tokenized stock in USDC, straight into your wallet.</p>

      <section className="till">
        <label className="shoot">
          <input type="file" accept="image/*" disabled={!!busy} onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ""; }} />
          <span>{busy || "Snap or upload a receipt"}</span>
        </label>
        <details>
          <summary>or paste an order email</summary>
          <textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste the order confirmation or payment message" />
          <button disabled={!!busy || !text.trim()} onClick={() => void send({ text })}>Read it</button>
        </details>
        <div className="knobs">
          <label>Invest <input type="number" min={1} max={100} value={pct} onChange={(e) => setPct(+e.target.value)} />% of each receipt</label>
          <label>Up to $<input type="number" min={0.1} max={5} step={0.5} value={cap} onChange={(e) => setCap(+e.target.value)} /> a time</label>
        </div>
        {address && !grant && BUYER && (
          <div className="grant">
            <label>Weekly allowance $<input type="number" min={1} value={weekly} onChange={(e) => setWeekly(+e.target.value)} /></label>
            <button onClick={() => void authorize()} disabled={!!busy}>Let the agent buy for me</button>
            <small>One signature. The agent can only turn this allowance into stock delivered to you. By signing you confirm you are not a US person.</small>
          </div>
        )}
        {grant && (
          <p className="on">Agent on: up to ${grant.weekly} a week. <button className="link" onClick={() => void revoke()}>Revoke</button></p>
        )}
        {error && <p className="error" role="alert">{error}</p>}
      </section>

      {result && <Slip r={result} />}

      {owned.length > 0 && (
        <section className="paper">
          <h2>Your shelf</h2>
          <dl>
            {owned.map((m) => (
              <div key={m.symbol}><dt>{m.symbol} · {m.name}</dt><dd>{shares(m.held)} sh</dd></div>
            ))}
          </dl>
        </section>
      )}

      <footer>Tokenized stocks give economic exposure, not voting or company rights. Not offered to US persons. Not investment advice.</footer>
    </main>
  );
}

function Slip({ r }: { r: Result }) {
  const { receipt } = r;
  return (
    <section className="paper print" aria-live="polite">
      <h2>{receipt.merchant}</h2>
      <dl>
        <div><dt>{receipt.item}</dt><dd>{receipt.total.toFixed(2)} {receipt.currency}</dd></div>
        {"symbol" in r && (
          <>
            <div><dt>Parent</dt><dd>{r.name}</dd></div>
            <div><dt>{r.status === "bought" ? "Spent" : "Would spend"}</dt><dd>{r.usdc.toFixed(2)} USDC</dd></div>
          </>
        )}
        {"price" in r && <div><dt>Price per token</dt><dd>${r.price.toFixed(2)}</dd></div>}
        {"price" in r && <div><dt>Share it tracks</dt><dd>${r.reference.toFixed(2)}</dd></div>}
        {"shares" in r && <div className="total"><dt>{r.symbol}</dt><dd>{shares(r.shares)} sh</dd></div>}
      </dl>
      {r.status === "no-stock" && <p>No listed parent company on Coinbase Tokenized Stocks, so nothing was bought.</p>}
      {r.status === "too-small" && <p>That share of the receipt is under 10 cents, so nothing was bought.</p>}
      {r.status === "no-market" && <p>{r.symbol}: {r.reason}. Nothing was bought.</p>}
      {r.status === "preview" && <p>Switch the agent on and send the receipt again to buy it.</p>}
      {r.status === "already" && <p>This receipt has already bought its stock.</p>}
      {r.status === "bought" && (
        <p>
          You bought {receipt.item} and now own {shares(r.shares)} {r.symbol.slice(0, -1)}.{" "}
          <a href={`/c/${r.tx}`}>Share card</a> · <a href={`https://basescan.org/tx/${r.tx}`} target="_blank" rel="noreferrer">Transaction</a>
        </p>
      )}
    </section>
  );
}

// phone photos are several MB; the model reads 1600px fine
async function shrink(file: File) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * k);
  canvas.height = Math.round(bmp.height * k);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.85);
}
