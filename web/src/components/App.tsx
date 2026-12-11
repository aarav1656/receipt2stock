"use client";
import { useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAccount, useConnect, useDisconnect, useReadContracts, useSignMessage, useSwitchChain, useWriteContract, type Connector } from "wagmi";
import { erc20Abi, type Hex } from "viem";
import { requestSpendPermission } from "@base-org/account/spend-permission";
import { spendPermissionManagerAbi, spendPermissionManagerAddress } from "@/lib/spm";
import { BUYER, DATA_SUFFIX, USDC, buyerAbi, client, stockAbi } from "@/lib/chain";
import { sessionMessage } from "@/lib/session-message.mjs";
import { BRANDS } from "@/lib/merchants.mjs";
import { subscriptions } from "@/lib/subscriptions.mjs";
import markets from "../../data/markets.json";
import type { Item, Settings } from "@/lib/engine";
import type { Permission } from "@/lib/execute";

type Server = { email: string; active: boolean; settings: Settings; items: Item[]; payees: Record<string, string> };
type Grant = { session: string; permission?: Permission };

const key = (a: string) => "receipt2stock:" + a.toLowerCase();
const shares = (n: number) => n.toFixed(n < 0.001 ? 6 : 4);
const usd = (units: string | number) => "$" + (Number(units) / 1e6).toFixed(2);
const ticker = (symbol: string) => symbol.replace(/c$/, "");
const STARTERS = ["Netflix", "Uber", "Amazon", "Apple", "YouTube", "Google", "Microsoft", "DoorDash"];
// what people already pay, and the ticker that company's receipt buys
const TAPE = [["Netflix", "Netflix"], ["Uber", "Uber"], ["Amazon Prime", "Amazon"], ["iCloud", "Apple"], ["YouTube Premium", "YouTube"], ["Microsoft 365", "Microsoft"]]
  .map(([paid, brand]) => [paid, BRANDS.find((b) => b.name === brand)!.symbol]);
const DEFAULTS: Settings = { mode: "flat", flat: 1, pct: 10, cap: 5, threshold: 1 };

export function App() {
  const { address, connector } = useAccount();
  const { connectors, connect, isPending: connecting, error: connectError } = useConnect();
  const { switchChainAsync } = useSwitchChain();
  const { disconnect } = useDisconnect();
  const { signMessageAsync } = useSignMessage();
  const { writeContractAsync } = useWriteContract();
  const [grant, setGrant] = useState<Grant | null>(null);
  const [weekly, setWeekly] = useState(10);
  const [settings, setSettings] = useState<Settings>(DEFAULTS);
  const [picked, setPicked] = useState<string[]>(STARTERS);
  const [mailbox, setMailbox] = useState<"gmail" | "outlook">("gmail");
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

  // Base Account signs a Spend Permission; every other wallet approves USDC and sets an onchain weekly limit
  const smart = connector?.type === "baseAccount";

  const mined = async (hash: Hex) => {
    const receipt = await client.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new Error("that transaction reverted, try again");
  };

  const authorize = () =>
    run("Waiting for your wallet", async () => {
      if (!address || !connector || !BUYER) return;
      await switchChainAsync({ chainId: 8453 });
      const expires = Date.now() + 30 * 86_400_000;
      const signed = await signMessageAsync({ message: sessionMessage(window.location.host, address, expires) });
      const r = await fetch("/api/session", { method: "POST", body: JSON.stringify({ account: address, expires, signature: signed }) });
      const { session, error } = await r.json();
      if (!session) throw new Error(error);
      const units = BigInt(Math.round(weekly * 1e6));
      let next: Grant;
      if (smart) {
        const provider = (await connector.getProvider()) as Parameters<typeof requestSpendPermission>[0]["provider"];
        const sp = await requestSpendPermission({ provider, account: address, spender: BUYER, token: USDC, chainId: 8453, allowance: units, periodInDays: 7 });
        const permission = sp.permission as Permission;
        await call("POST", session, { account: address, permission, signature: sp.signature, settings });
        next = { session, permission };
      } else {
        // a year of weekly limits; the contract still releases only one week's worth in any week
        const year = units * 52n;
        const approved = await client.readContract({ address: USDC, abi: erc20Abi, functionName: "allowance", args: [address, BUYER] });
        if (approved < year) {
          setBusy("Approve USDC in your wallet");
          await mined(await writeContractAsync({ address: USDC, abi: erc20Abi, functionName: "approve", args: [BUYER, year], chainId: 8453, dataSuffix: DATA_SUFFIX }));
        }
        setBusy("Set your weekly limit in your wallet");
        await mined(await writeContractAsync({ address: BUYER, abi: buyerAbi, functionName: "setWeeklyLimit", args: [units], chainId: 8453, dataSuffix: DATA_SUFFIX }));
        await call("POST", session, { account: address, allowance: true, settings });
        next = { session };
      }
      localStorage.setItem(key(address), JSON.stringify(next));
      setGrant(next);
    });

  const revoke = () =>
    run("Revoking", async () => {
      if (!address || !grant) return;
      await switchChainAsync({ chainId: 8453 });
      const p = grant.permission;
      await mined(p
        ? await writeContractAsync({
            address: spendPermissionManagerAddress, abi: spendPermissionManagerAbi, functionName: "revoke",
            args: [{ ...p, allowance: BigInt(p.allowance), salt: BigInt(p.salt) }], dataSuffix: DATA_SUFFIX,
          })
        : await writeContractAsync({ address: BUYER!, abi: buyerAbi, functionName: "revoke", dataSuffix: DATA_SUFFIX }));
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

  const domains = BRANDS.filter((b) => picked.includes(b.name)).flatMap((b) => b.domains);
  const subs = subscriptions(user?.items ?? []);
  const monthly = subs.reduce((s, x) => s + x.units, 0);
  const on = !!user?.active;
  const pending = (user?.items ?? []).filter((i) => i.status === "pending");
  const buckets = [...new Set(pending.map((i) => i.symbol!))].map((symbol) => ({
    symbol, units: pending.filter((i) => i.symbol === symbol).reduce((s, i) => s + Number(i.units), 0),
  }));

  const chip = (b: (typeof BRANDS)[number]) => (
    <label key={b.name} data-on={picked.includes(b.name)}>
      <input type="checkbox" checked={picked.includes(b.name)} onChange={() => setPicked(picked.includes(b.name) ? picked.filter((p) => p !== b.name) : [...picked, b.name])} />
      {b.name}
    </label>
  );

  return (
    <main>
      <header>
        <strong className="brand">Receipt2Stock</strong>
        {address ? (
          <button className="link" onClick={() => disconnect()}>{address.slice(0, 6)}…{address.slice(-4)} · sign out</button>
        ) : (
          <a className="link" href="#wallets">Connect wallet</a>
        )}
      </header>

      <h1>You already pay Netflix, Uber and Amazon. <em>Now you own a piece of them.</em></h1>
      <p className="lede">Set it up once. Every receipt your inbox forwards buys that company&apos;s stock with USDC on Base, into your own wallet. Nothing to do per purchase.</p>

      {!on && (
        <section className="paper print tape">
          <dl>
            <div className="head"><dt>You pay</dt><dd>You own</dd></div>
            {TAPE.map(([paid, symbol]) => (
              <div key={paid}><dt>{paid}</dt><dd>{ticker(symbol)}</dd></div>
            ))}
          </dl>
          <p className="stamp" aria-hidden="true">Owned</p>
        </section>
      )}

      <ol className="steps">
        <Step n={1} title="Connect your wallet" done={!!address}>
          {!address && <Wallets connectors={connectors} busy={connecting} pick={(c) => connect({ connector: c, chainId: 8453 })} />}
          {connectError && !address && <p className="error" role="alert">{connectError.message.split("\n")[0]}</p>}
        </Step>
        <Step n={2} title={!address ? "Grant a weekly allowance" : smart ? "Sign a weekly allowance" : "Approve USDC and set a weekly limit"} done={on}>
          {address && !on && (
            <>
              <label>Up to $<input type="number" min={1} value={weekly} onChange={(e) => setWeekly(+e.target.value)} /> a week</label>
              <button onClick={() => void authorize()} disabled={!!busy || !BUYER}>{busy || "Let receipts buy for me"}</button>
              <small>
                {smart
                  ? "One signature. The allowance only turns into stock delivered to your wallet."
                  : "Sign in, approve USDC, set the limit. The contract takes at most that much in any week, only as stock delivered to your wallet. Needs a little ETH on Base for gas."}
                {" "}By signing you confirm you are not a US person.
              </small>
            </>
          )}
          {on && (
            <>
              <Rules settings={settings} save={save} />
              <button className="link" onClick={() => void revoke()} disabled={!!busy}>Revoke the allowance</button>
            </>
          )}
        </Step>
        <Step n={3} title="Copy your address">
          {user?.email && <Copy value={user.email} />}
        </Step>
        <Step n={4} title="Set one mail filter">
          {user?.email && (
            <>
              <div className="chips">{BRANDS.filter((b) => STARTERS.includes(b.name)).map(chip)}</div>
              <details>
                <summary>All {BRANDS.length} brands</summary>
                <div className="chips">{BRANDS.filter((b) => !STARTERS.includes(b.name)).map(chip)}</div>
              </details>
              <div className="tabs" role="group" aria-label="Mailbox">
                {(["gmail", "outlook"] as const).map((m) => (
                  <button key={m} className="link" aria-pressed={mailbox === m} onClick={() => setMailbox(m)}>{m === "gmail" ? "Gmail" : "Outlook"}</button>
                ))}
              </div>
              {mailbox === "gmail" ? (
                <ol>
                  <li>Open Settings (the gear), <b>See all settings</b>, <b>Forwarding and POP/IMAP</b>, <b>Add a forwarding address</b>. Paste your address, then Next, Proceed, OK.</li>
                  <li>Google sends a code to that address. It appears under Activity within a minute. Enter it in Gmail and press <b>Verify</b>.</li>
                  <li>Open <b>Filters and Blocked Addresses</b>, <b>Create a new filter</b>, and paste this into <b>From</b>:<Copy value={domains.join(" OR ")} /></li>
                  <li>Press <b>Create filter</b>, tick <b>Forward it to</b>, choose your address, then <b>Create filter</b>.</li>
                </ol>
              ) : (
                <ol>
                  <li>Open Settings (the gear), <b>Mail</b>, <b>Rules</b>, <b>Add new rule</b>, and name it Receipts.</li>
                  <li>Add the condition <b>Sender address includes</b>. Type each of these and press Enter:<Copy value={domains.join(" ")} /></li>
                  <li>Add the action <b>Redirect to</b> and paste your address. Redirect keeps the merchant&apos;s signature on the mail.</li>
                  <li>Press <b>Save</b>.</li>
                </ol>
              )}
            </>
          )}
        </Step>
      </ol>
      {error && <p className="error" role="alert">{error}</p>}
      {server.error && <p className="error" role="alert">{(server.error as Error).message}</p>}

      {subs.length > 0 && (
        <section className="paper">
          <h2>Your subscriptions</h2>
          <dl>
            {subs.map((s) => {
              const price = markets.buyable.find((m) => m.symbol === s.symbol)?.priceUsd;
              return (
                <div key={s.merchant + s.plan}>
                  <dt>{s.plan} → {ticker(s.symbol)}</dt>
                  <dd>{usd(s.units)} a month{price ? <small> about {shares(s.units / 1e6 / price)} sh</small> : null}</dd>
                </div>
              );
            })}
            <div className="total"><dt>A year of this</dt><dd>{usd(monthly * 12)} in stock</dd></div>
          </dl>
        </section>
      )}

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

      {on && grant && <Payees account={address!} list={user.payees} busy={!!busy} load={() => fetch("/api/user?payments&account=" + address, { headers: { "x-session": grant.session } }).then(async (r) => {
        const data = await r.json();
        if (!r.ok) throw new Error(data.error);
        return data.payments as Payment[];
      })} set={(payee, merchant) => run("Saving", async () => { await call("POST", grant.session, { account: address, payee: { address: payee, merchant } }); await server.refetch(); })} />}

      {on && (
        <label className="photo">
          Paid in a shop with no email receipt? <span>{busy || "Add a photo"}</span>
          <input type="file" accept="image/*" disabled={!!busy} onChange={(e) => { void photo(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
      )}

      <footer>Tokenized stocks give economic exposure, not voting or company rights. Not offered to US persons. Not investment advice.</footer>
    </main>
  );
}

const MARKS: Record<string, string> = { baseAccount: "#0000ff", walletConnect: "#3b99fc" };

// Base Account first, then every installed browser wallet, then WalletConnect for phones.
function Wallets({ connectors, busy, pick }: { connectors: readonly Connector[]; busy: boolean; pick: (c: Connector) => void }) {
  const rank = (c: Connector) => (c.type === "baseAccount" ? 0 : c.type === "walletConnect" ? 2 : 1);
  return (
    <ul className="wallets" id="wallets">
      {[...connectors].sort((a, b) => rank(a) - rank(b)).map((c) => (
        <li key={c.uid}>
          <button disabled={busy} onClick={() => pick(c)}>
            {c.icon ? <img src={c.icon.trim()} alt="" width={28} height={28} /> : <i style={{ background: MARKS[c.type] }} aria-hidden="true" />}
            <span>{c.type === "walletConnect" ? "Phone wallet (WalletConnect)" : c.name}</span>
          </button>
        </li>
      ))}
    </ul>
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

type Payment = { address: string; count: number; usdc: number };

// Name a merchant's address once; every later USDC payment to it buys that company's stock.
function Payees({ account, list, busy, load, set }: { account: string; list: Record<string, string>; busy: boolean; load: () => Promise<Payment[]>; set: (address: string, merchant: string) => void }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const recent = useQuery({ queryKey: ["payments", account, Object.keys(list).length], queryFn: load, enabled: open, retry: false });
  return (
    <details className="till" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Pay merchants in USDC from this wallet? Name them once.</summary>
      <div className="payees">
        {Object.entries(list).map(([a, m]) => (
          <p key={a}>{m} · {a.slice(0, 8)}…{a.slice(-4)} <button className="link" onClick={() => set(a, "")}>remove</button></p>
        ))}
        {recent.isFetching && <p>Reading your recent payments from Base…</p>}
        {recent.error && <p className="error" role="alert">{(recent.error as Error).message}</p>}
        {recent.data?.length === 0 && <p>No unnamed USDC payments in the last week. Paste an address below.</p>}
        {recent.data?.map((p) => (
          <Payee key={p.address} busy={busy} set={set} address={p.address}>
            <a href={"https://basescan.org/address/" + p.address} target="_blank" rel="noreferrer">{p.address.slice(0, 8)}…{p.address.slice(-4)}</a> · {p.count} × · ${p.usdc.toFixed(2)}
          </Payee>
        ))}
        <input aria-label="Merchant wallet address" placeholder="Or paste a 0x address you pay" value={typed} onChange={(e) => setTyped(e.target.value.trim())} />
        {/^0x[0-9a-fA-F]{40}$/.test(typed) && <Payee busy={busy} set={(a, m) => { set(a, m); setTyped(""); }} address={typed}>This address</Payee>}
      </div>
    </details>
  );
}

function Payee({ address, busy, set, children }: { address: string; busy: boolean; set: (address: string, merchant: string) => void; children: ReactNode }) {
  return (
    <p className="payee">
      <span>{children}</span>
      <select aria-label={"Merchant for " + address} defaultValue="" disabled={busy} onChange={(e) => e.target.value && set(address, e.target.value)}>
        <option value="">is…</option>
        {BRANDS.map((b) => <option key={b.name}>{b.name}</option>)}
      </select>
    </p>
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
  const tx = i.tx && (
    <>
      <a href={`https://basescan.org/tx/${i.tx}`} target="_blank" rel="noreferrer">basescan {i.tx.slice(0, 10)}…</a> · <a href={`/c/${i.tx}`}>share card</a>
    </>
  );
  const proof = i.proof?.startsWith("USDC payment") ? "Paid from your wallet" : i.source === "photo" ? "Receipt photo" : i.proof;
  return (
    <li data-status={i.status}>
      <p>
        <b>{i.merchant}</b> {i.total ? <>{i.total.toLocaleString()} {i.currency}</> : null}
        {i.status === "skipped" && " · nothing bought"}
        {i.status === "cancelled" && <> · refunded before buying, {usd(i.units ?? 0)} released</>}
        {i.status === "refunded" && <> · refunded, the {name} stays yours</>}
        {i.code && <> · code <b>{i.code}</b></>}
        {i.link && <> · <a href={i.link} target="_blank" rel="noreferrer">Confirm forwarding</a></>}
      </p>
      {(i.status === "pending" || i.status === "bought") && (
        <ol className="track">
          <li data-on>{i.source === "email" ? "Receipt verified" : "Purchase seen"}</li>
          <li data-on>{usd(i.units ?? 0)} {i.status === "pending" ? "pending for " + name : "set aside"}</li>
          <li data-on={i.status === "bought"}>{i.status === "bought" ? "Bought " + (i.shares ? shares(i.shares) + " " : "") + name : "Bought"}</li>
        </ol>
      )}
      <small>
        {[proof, i.note].filter(Boolean).join(" · ")}
        {tx && <> · {tx}</>}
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
