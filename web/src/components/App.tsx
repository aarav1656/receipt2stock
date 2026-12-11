"use client";
import { useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAccount, useConnect, useDisconnect, useReadContracts, useSignMessage, useWriteContract } from "wagmi";
import { requestSpendPermission } from "@base-org/account/spend-permission";
import { spendPermissionManagerAbi, spendPermissionManagerAddress } from "@/lib/spm";
import { BUYER, DATA_SUFFIX, USDC, stockAbi } from "@/lib/chain";
import { sessionMessage } from "@/lib/session-message.mjs";
import { BRANDS } from "@/lib/merchants.mjs";
import markets from "../../data/markets.json";
import type { Item, Settings } from "@/lib/engine";
import type { Permission } from "@/lib/execute";

type Server = { email: string; active: boolean; settings: Settings; items: Item[]; payees: Record<string, string> };
type Grant = { session: string; permission?: Permission };

const key = (a: string) => "receipt2stock:" + a.toLowerCase();
const shares = (n: number) => n.toFixed(n < 0.001 ? 6 : 4);
const usd = (units: string | number) => "$" + (Number(units) / 1e6).toFixed(2);
const ticker = (symbol: string) => symbol.replace(/c$/, "");
const STARTERS = ["Netflix", "Uber", "Amazon", "Apple", "Google", "DoorDash"];
const DEFAULTS: Settings = { mode: "flat", flat: 1, pct: 10, cap: 5, threshold: 1 };

export function App() {
  const { address, connector } = useAccount();
  const { connectors, connect, isPending: connecting } = useConnect();
  const { disconnect } = useDisconnect();
  const { signMessageAsync } = useSignMessage();
  const { writeContractAsync } = useWriteContract();
  const [grant, setGrant] = useState<Grant | null>(null);
  const [weekly, setWeekly] = useState(10);
  const [settings, setSettings] = useState<Settings>(DEFAULTS);
  const [picked, setPicked] = useState<string[]>(STARTERS);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const saved = address ? localStorage.getItem(key(address)) : null;
    setGrant(saved ? (JSON.parse(saved) as Grant) : null);
  }, [address]);

  const call = async (method: string, session: string, body?: object) => {
    const r = await fetch("/api/user" + (method === "POST" ? "" : "?account=" + address), {
      method, headers: { "x-session": session }, body: body && JSON.stringify(body),
    });
    const data = await r.json();
    if (!r.ok) throw new Error(data.error);
    return data.user as Server | null;
  };

  const server = useQuery({
    queryKey: ["user", address, grant?.session],
    queryFn: () => call("GET", grant!.session),
    enabled: !!address && !!grant,
    refetchInterval: 5000,
    retry: false,
  });
  const user = grant ? server.data : null;
  useEffect(() => { if (user) setSettings(user.settings); }, [JSON.stringify(user?.settings)]);

  const holdings = useReadContracts({
    contracts: markets.buyable.map((m) => ({ address: m.address as `0x${string}`, abi: stockAbi, functionName: "balanceOfUI", args: [address!] }) as const),
    query: { enabled: !!address, refetchInterval: 20_000 },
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
      const permission = sp.permission as Permission;
      await call("POST", session, { account: address, permission, signature: sp.signature, settings });
      const next = { session, permission };
      localStorage.setItem(key(address), JSON.stringify(next));
      setGrant(next);
    });

  const revoke = () =>
    run("Revoking", async () => {
      if (!address || !grant?.permission) return;
      const p = grant.permission;
      await writeContractAsync({
        address: spendPermissionManagerAddress, abi: spendPermissionManagerAbi, functionName: "revoke",
        args: [{ ...p, allowance: BigInt(p.allowance), salt: BigInt(p.salt) }], dataSuffix: DATA_SUFFIX,
      });
      await call("DELETE", grant.session);
      localStorage.removeItem(key(address));
      setGrant(null);
    });

  const save = (next: Settings) => {
    setSettings(next);
    if (user && grant) void run("Saving", async () => { await call("POST", grant.session, { account: address, settings: next }); });
  };

  const photo = (file?: File) =>
    file && grant &&
    run("Reading your receipt", async () => {
      const r = await fetch("/api/receipt", {
        method: "POST", headers: { "x-session": grant.session }, body: JSON.stringify({ account: address, image: await shrink(file) }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error);
      if (data.status === "no-stock") throw new Error(data.merchant + " has no tokenized parent company, so nothing was bought.");
      if (data.status === "duplicate") throw new Error("That receipt has already counted.");
      void server.refetch();
    });

  const filter = BRANDS.filter((b) => picked.includes(b.name)).flatMap((b) => b.domains).join(" OR ");
  const on = !!user?.active;
  const pending = (user?.items ?? []).filter((i) => i.status === "pending");
  const buckets = [...new Set(pending.map((i) => i.symbol!))].map((symbol) => ({
    symbol, units: pending.filter((i) => i.symbol === symbol).reduce((s, i) => s + Number(i.units), 0),
  }));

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

      <h1>Every purchase becomes <em>ownership.</em></h1>
      <p className="lede">Your Netflix receipt buys Netflix. Set it up once: receipts forward themselves, and the stock lands in your own wallet.</p>

      <ol className="steps">
        <Step n={1} title="Connect your wallet" done={!!address}>
          {!address && <button disabled={connecting} onClick={() => connect({ connector: connectors[0] })}>Sign in with Base</button>}
        </Step>
        <Step n={2} title="Grant a weekly allowance" done={on}>
          {address && !on && (
            <>
              <label>Up to $<input type="number" min={1} value={weekly} onChange={(e) => setWeekly(+e.target.value)} /> a week</label>
              <button onClick={() => void authorize()} disabled={!!busy || !BUYER}>{busy || "Let receipts buy for me"}</button>
              <small>One signature. The allowance only turns into stock delivered to your wallet. By signing you confirm you are not a US person.</small>
            </>
          )}
          {on && (
            <>
              <Rules settings={settings} save={save} />
              <button className="link" onClick={() => void revoke()} disabled={!!busy}>Revoke the allowance</button>
            </>
          )}
        </Step>
        <Step n={3} title="Copy your forwarding address">
          {user?.email && <Copy value={user.email} />}
        </Step>
        <Step n={4} title="Set one email filter">
          {user?.email && (
            <>
              <div className="chips">
                {BRANDS.map((b) => (
                  <label key={b.name} data-on={picked.includes(b.name)}>
                    <input type="checkbox" checked={picked.includes(b.name)} onChange={() => setPicked(picked.includes(b.name) ? picked.filter((p) => p !== b.name) : [...picked, b.name])} />
                    {b.name}
                  </label>
                ))}
              </div>
              <ol>
                <li>Gmail, Settings, Forwarding: add your address. Gmail sends a code, and it appears below within a minute.</li>
                <li>Gmail, Settings, Filters, Create new filter. Paste this into From:<Copy value={filter} /></li>
                <li>Create filter, tick Forward it to, pick your address. In Outlook, make a rule with Redirect to.</li>
              </ol>
            </>
          )}
        </Step>
      </ol>
      {error && <p className="error" role="alert">{error}</p>}
      {server.error && <p className="error" role="alert">{(server.error as Error).message}</p>}

      {buckets.length > 0 && (
        <section className="paper">
          <h2>Filling up</h2>
          {buckets.map((b) => (
            <div className="bucket" key={b.symbol}>
              <span>{ticker(b.symbol)}</span>
              <progress max={settings.threshold * 1e6} value={Math.min(b.units, settings.threshold * 1e6)} />
              <span>{b.units >= settings.threshold * 1e6 ? usd(b.units) + ", ready to buy" : usd(b.units) + " of " + usd(settings.threshold * 1e6)}</span>
            </div>
          ))}
        </section>
      )}

      {user && (
        <section className="paper print" aria-live="polite">
          <h2>Activity</h2>
          {user.items.length === 0 && <p>Waiting for your next receipt. Nothing to do.</p>}
          <ul className="feed">{user.items.map((i) => <Line key={i.key} i={i} />)}</ul>
        </section>
      )}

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

      {on && grant && (
        <details className="till">
          <summary>Pay merchants in USDC from this wallet? Name them once.</summary>
          <Payees list={user.payees} busy={!!busy} set={(payee, merchant) => run("Saving", async () => { await call("POST", grant.session, { account: address, payee: { address: payee, merchant } }); await server.refetch(); })} />
        </details>
      )}

      {on && (
        <details className="till">
          <summary>Paid in a shop with no email receipt? Snap it.</summary>
          <label className="shoot">
            <input type="file" accept="image/*" disabled={!!busy} onChange={(e) => { void photo(e.target.files?.[0]); e.target.value = ""; }} />
            <span>{busy || "Upload a receipt photo"}</span>
          </label>
        </details>
      )}

      <footer>Tokenized stocks give economic exposure, not voting or company rights. Not offered to US persons. Not investment advice.</footer>
    </main>
  );
}

function Step({ n, title, done, children }: { n: number; title: string; done?: boolean; children?: ReactNode }) {
  return (
    <li data-done={done}>
      <h2><span>{done ? "✓" : n}</span>{title}</h2>
      {children}
    </li>
  );
}

function Rules({ settings: s, save }: { settings: Settings; save: (s: Settings) => void }) {
  const num = (field: "flat" | "pct" | "cap" | "threshold", max: number, min = 0.1) => (
    <input type="number" min={min} max={max} step={field === "pct" ? 1 : 0.5} defaultValue={s[field]} key={s[field]} onBlur={(e) => +e.target.value !== s[field] && save({ ...s, [field]: +e.target.value })} />
  );
  return (
    <div className="knobs">
      <label>
        Each purchase sets aside{" "}
        <select value={s.mode} onChange={(e) => save({ ...s, mode: e.target.value })}>
          <option value="flat">a flat amount</option>
          <option value="pct">a share</option>
        </select>
      </label>
      {s.mode === "flat" ? <label>of ${num("flat", 5)}</label> : <label>of {num("pct", 100, 1)}%, up to ${num("cap", 5)}</label>}
      <label>and buys when a stock reaches ${num("threshold", 5)}</label>
    </div>
  );
}

function Payees({ list, busy, set }: { list: Record<string, string>; busy: boolean; set: (address: string, merchant: string) => void }) {
  const [address, setAddress] = useState("");
  const [merchant, setMerchant] = useState("Uber");
  return (
    <div className="payees">
      <input aria-label="Merchant wallet address" placeholder="0x address you pay" value={address} onChange={(e) => setAddress(e.target.value.trim())} />
      <select aria-label="Merchant" value={merchant} onChange={(e) => setMerchant(e.target.value)}>
        {BRANDS.map((b) => <option key={b.name}>{b.name}</option>)}
      </select>
      <button disabled={busy || !/^0x[0-9a-fA-F]{40}$/.test(address)} onClick={() => { set(address, merchant); setAddress(""); }}>Add</button>
      <ul>
        {Object.entries(list).map(([a, m]) => (
          <li key={a}>{m}: {a.slice(0, 8)}…{a.slice(-4)} <button className="link" onClick={() => set(a, "")}>remove</button></li>
        ))}
      </ul>
    </div>
  );
}

function Copy({ value }: { value: string }) {
  const [done, setDone] = useState(false);
  return (
    <button className="copy" onClick={() => void navigator.clipboard.writeText(value).then(() => setDone(true))}>
      <code>{value}</code>
      <span>{done ? "Copied" : "Copy"}</span>
    </button>
  );
}

function Line({ i }: { i: Item }) {
  const name = i.symbol ? ticker(i.symbol) : "";
  const outcome = {
    pending: <>{usd(i.units ?? 0)} set aside for {name}</>,
    bought: <>bought {i.shares ? shares(i.shares) : ""} {name} with {usd(i.units ?? 0)}</>,
    cancelled: <>refunded before buying, {usd(i.units ?? 0)} released</>,
    refunded: <>refunded, the {name} stays yours</>,
    skipped: <>nothing bought</>,
    info: <>{i.code ? <>code <b>{i.code}</b></> : null} {i.link && <a href={i.link} target="_blank" rel="noreferrer">Confirm forwarding</a>}</>,
  }[i.status];
  return (
    <li data-status={i.status}>
      <p>
        <b>{i.merchant}</b> {i.total ? <>{i.total.toLocaleString()} {i.currency}</> : null} → {outcome}
      </p>
      <small>
        {[i.proof?.startsWith("USDC payment") ? "Paid from your wallet" : i.proof, i.note].filter(Boolean).join(" · ")}
        {i.tx && <> · <a href={`https://basescan.org/tx/${i.tx}`} target="_blank" rel="noreferrer">tx {i.tx.slice(0, 10)}…</a> · <a href={`/c/${i.tx}`}>share card</a></>}
      </small>
    </li>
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
