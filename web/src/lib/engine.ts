// Purchases come in (receipt mail, wallet payments, a photo), set aside USDC per stock, and buy when a bucket fills.
import { createHash, randomBytes } from "node:crypto";
import { createPublicClient, erc20Abi, getAddress, http, type Address, type Hex } from "viem";
import { BUYER, USDC, client } from "./chain";
import { execute, isUsed, type Permission } from "./execute";
import { add, allocation, arrival, cleanSettings, due, refund, DEFAULT_SETTINGS } from "./ledger.mjs";
import { dkimSummary, readConfirmation, readMail, Rejected } from "./mail.mjs";
import { BRANDS } from "./merchants.mjs";
import { toUsd } from "./receipt.mjs";
import { load, locked, save } from "./store.mjs";

export type Item = {
  key: string; at: number; source: "email" | "inbox" | "wallet" | "photo" | "gmail"; merchant: string;
  status: "pending" | "bought" | "cancelled" | "refunded" | "skipped" | "info" | "history";
  symbol?: string; units?: string; total?: number; currency?: string; usd?: number; proof?: string; note?: string;
  tx?: string; shares?: number; batch?: Hex; batchAt?: number; retryAt?: number; link?: string; code?: string;
  plan?: string; yearly?: boolean; sent?: number; // a subscription named on the receipt, and when it was sent
};
export type Settings = typeof DEFAULT_SETTINGS;
export type Provider = "gmail";
// a connected mailbox: a Composio connection id, or our own encrypted refresh token
export type Linked = { email: string; connection?: string; token?: string; connectedAt: number; lastSyncAt?: number; state: "scanning" | "live" | "error"; scanned: number; seen: string[]; error?: string };
export type User = {
  account: Address; inbox: string; permission: Permission | null; signature: Hex | null; settings: Settings;
  allowance?: boolean; // a browser or mobile wallet: USDC approval and onchain weekly limit instead of a spend permission
  refunded: string[]; items: Item[]; watchFromBlock: string;
  payees?: Record<string, string>; // address the user pays -> merchant name
  linked?: Partial<Record<Provider, Linked>>;
};
type State = { users: Record<string, User>; inboxes: Record<string, string>; seenMail: string[] };

const sha = (s: string) => ("0x" + createHash("sha256").update(s).digest("hex")) as Hex;
const read = () => load() as State;
const KEEP = 3000; // feed entries per user, enough for a year of receipts

export function change<T>(account: string, fn: (user: User, state: State) => T) {
  return locked(() => {
    const state = read();
    const user = state.users[account.toLowerCase()];
    if (!user) throw new Error("no such user");
    const out = fn(user, state);
    // pending purchases are money owed; only settled history is trimmed
    for (let i = 0; user.items.length > KEEP && i < user.items.length; ) {
      if (user.items[i].status === "pending") i++;
      else user.items.splice(i, 1);
    }
    save(state);
    return out;
  });
}

export const userOf = (account: string): User | undefined => read().users[account.toLowerCase()];
export const users = () => Object.values(read().users);
export const active = (user?: User) => !!user && (!!user.permission || !!user.allowance);

const fresh = (account: Address, block: bigint): User => ({ account: getAddress(account), inbox: "r" + randomBytes(10).toString("hex"), permission: null, signature: null, settings: DEFAULT_SETTINGS, refunded: [], items: [], watchFromBlock: String(block + 1n) });

// A record without an allowance: enough to connect a mailbox or take forwarded receipts before authorizing.
export async function join(account: Address) {
  const block = await client.getBlockNumber();
  return locked(() => {
    const state = read();
    const key = account.toLowerCase();
    const user = (state.users[key] ??= fresh(account, block));
    state.inboxes[user.inbox] = key;
    save(state);
    return user;
  });
}

// permission null: the wallet authorized with approve and setWeeklyLimit
export async function register(account: Address, permission: Permission | null, signature: Hex | null, settings: unknown) {
  const block = await client.getBlockNumber();
  return locked(() => {
    const state = read();
    const key = account.toLowerCase();
    const old = state.users[key];
    const user: User = old ?? fresh(account, block);
    if (!active(old)) user.watchFromBlock = String(block + 1n);
    Object.assign(user, { permission, signature, allowance: !permission, settings: cleanSettings(settings as Settings) });
    state.users[key] = user;
    state.inboxes[user.inbox] = key;
    save(state);
    return user;
  });
}

export const stop = (account: string) => change(account, (user) => ({ ...Object.assign(user, { permission: null, signature: null, allowance: false }) }));

export const updateSettings = (account: string, settings: unknown) =>
  change(account, (user) => ({ ...Object.assign(user, { settings: cleanSettings(settings as Settings) }) }));

type Purchase = { key: string; source: Item["source"]; merchant: string; symbol: string; total: number; currency: string; proof?: string; plan?: string; yearly?: boolean; sent?: number };

export async function addPurchase(account: string, p: Purchase) {
  const usd = await toUsd(p.total, p.currency);
  return change(account, (user) => {
    const units = allocation(usd, user.settings);
    if (units === 0n) return "too-small" as const;
    return add(user, { ...p, usd, at: Date.now(), status: "pending", units: String(units) }) ? ("added" as const) : ("duplicate" as const);
  });
}

const note = (account: string, item: Omit<Item, "at">) => change(account, (user) => void add(user, { ...item, at: Date.now() }));

// to: the addresses the message was delivered for. The unguessable local part names the user.
export async function ingestMail(raw: Buffer, to: string[]) {
  const state = read();
  const account = to.map((a) => state.inboxes[String(a).split("@")[0].trim().toLowerCase()]).find(Boolean);
  if (!account) return { status: "unknown-address" as const };

  try {
    const confirm = await readConfirmation(raw);
    if (confirm) {
      await note(account, { key: sha("gmail|" + confirm.link + confirm.code), source: "gmail", merchant: "Gmail", status: "info", note: "Forwarding confirmation", ...(confirm.link && { link: confirm.link }), ...(confirm.code && { code: confirm.code }) });
      return { status: "confirmation" as const };
    }
    return await ingest(account, await readMail(raw, { maxAgeDays: Number(process.env.R2S_MAX_AGE_DAYS) || 14 }), "email");
  } catch (e) {
    if (!(e instanceof Rejected)) throw e;
    await note(account, { key: sha(raw.toString("latin1")), source: "email", merchant: "Unverified mail", status: "skipped", note: e.message });
    return { status: "rejected" as const, reason: e.message };
  }
}

// A message read from the user's own connected mailbox. Mail that proves nothing leaves no trace.
export async function ingestRaw(account: string, raw: Buffer, { connectedAt }: { source: "inbox"; connectedAt: number }) {
  try {
    const mail = await readMail(raw, { maxAgeDays: Number(process.env.R2S_INBOX_MAX_AGE_DAYS) || 400 });
    return await ingest(account, mail, "inbox", arrival(mail.sent, connectedAt) === "history");
  } catch (e) {
    if (!(e instanceof Rejected)) throw e;
    return { status: "rejected" as const, reason: e.message };
  }
}

// One path for every source: dedupe by order across all of them, refunds, then buy or remember.
async function ingest(account: string, mail: Awaited<ReturnType<typeof readMail>>, source: "email" | "inbox", old = false) {
  const proof = mail.via === "dkim" ? "DKIM verified, " + mail.domain : "ARC verified by " + mail.via.slice(4) + ", " + mail.domain;
  const seen = { merchant: mail.brand, symbol: mail.symbol, proof };

  if (mail.kind === "refund") {
    const hit = await change(account, (user) => refund(user, mail.key));
    if (!hit && !old) await note(account, { ...seen, key: sha("refund|" + mail.key), source, status: "skipped", note: "Refund notice: " + mail.subject });
    return { status: "refund" as const, cancelled: hit };
  }
  if (mail.kind !== "receipt") return { status: "not-a-receipt" as const, merchant: mail.brand };
  if (!mail.amount) {
    if (!old) await note(account, { ...seen, key: mail.key, source, status: "skipped", note: "No total found in " + mail.subject });
    return { status: "no-total" as const, merchant: mail.brand };
  }
  const purchase = { ...seen, ...mail.amount, key: mail.key, source, sent: mail.sent, plan: mail.plan, yearly: mail.yearly };
  if (old) {
    const usd = await toUsd(mail.amount.total, mail.amount.currency);
    const added = await change(account, (user) => add(user, { ...purchase, usd, at: mail.sent, status: "history" }));
    return { status: added ? ("history" as const) : ("duplicate" as const), merchant: mail.brand };
  }
  const added = await addPurchase(account, purchase);
  if (added !== "added") return { status: added, merchant: mail.brand };
  await flush(account);
  const item = userOf(account)!.items.find((i) => i.key === mail.key)!;
  return { status: item.status, merchant: mail.brand, symbol: mail.symbol, proof, ...mail.amount, usdc: Number(item.units) / 1e6, shares: item.shares, tx: item.tx, note: item.note };
}

const memoOf = (items: Item[]) => [...new Set(items.map((i) => i.merchant))].join(" + ").slice(0, 40);

export function flush(account: string) {
  // the whole read, buy, record cycle holds the lock so two triggers never spend for the same purchase
  return locked(async () => {
    const state = read();
    const user = state.users[account.toLowerCase()];
    if (!user || !active(user)) return;
    const grant = user.permission && user.signature ? { permission: user.permission, signature: user.signature } : null;
    const now = Date.now();

    // a buy that was sent but never recorded (restart, timeout) is settled from the contract before anything else
    const waiting = new Set<string>();
    for (const batch of new Set(user.items.filter((i) => i.status === "pending" && i.batch).map((i) => i.batch!))) {
      const items = user.items.filter((i) => i.status === "pending" && i.batch === batch);
      if (await isUsed(user.account, batch)) for (const i of items) Object.assign(i, { status: "bought", note: undefined });
      else if (now - items[0].batchAt! < 300_000) for (const i of items) waiting.add(i.symbol!);
      else for (const i of items) delete i.batch;
    }

    for (const bucket of due(user, now)) {
      const items = bucket.items as Item[];
      if (waiting.has(bucket.symbol) || items.every((i) => (i.retryAt ?? 0) > now)) continue;
      const id = sha(items.map((i) => i.key).sort().join());
      for (const i of items) Object.assign(i, { batch: id, batchAt: now });
      save(state);
      try {
        const done = await execute(user.account, grant, bucket.symbol, bucket.units, id, memoOf(items));
        for (const i of items) {
          Object.assign(i, { status: "bought", tx: done.tx, shares: (done.shares * Number(i.units)) / Number(bucket.units), note: undefined });
        }
      } catch (e) {
        const reason = (e as Error).message.split("\n")[0].slice(0, 160);
        console.warn("buy", bucket.symbol, reason);
        for (const i of items) Object.assign(i, { note: "Waiting: " + reason, retryAt: now + 300_000 });
        // keep the batch id when the transaction may be on its way: the contract settles it above
        if (!(e as { sent?: boolean }).sent) for (const i of items) delete i.batch;
      }
      save(state);
    }
    save(state);
  });
}

// merchant "" forgets the address
export const setPayee = (account: string, address: Address, merchant: string) =>
  change(account, (user) => {
    const payees = { ...user.payees };
    if (merchant) payees[getAddress(address)] = BRANDS.find((b) => b.name === merchant)!.name;
    else delete payees[getAddress(address)];
    return { ...Object.assign(user, { payees }) };
  });

// USDC the user paid from their own wallet to an address they have named as a merchant.
async function watchWallet(user: User, head: bigint) {
  const payees = Object.keys(user.payees ?? {}) as Address[];
  const from = BigInt(user.watchFromBlock);
  if (head < from) return;
  const to = head - from > 1999n ? from + 1999n : head;
  const logs = payees.length
    ? await client.getContractEvents({ address: USDC, abi: erc20Abi, eventName: "Transfer", args: { from: user.account, to: payees }, fromBlock: from, toBlock: to })
    : [];
  for (const log of logs) {
    const brand = BRANDS.find((b) => b.name === user.payees![getAddress(log.args.to!)])!;
    await addPurchase(user.account, {
      key: sha("tx|" + log.transactionHash + "|" + log.logIndex), source: "wallet", merchant: brand.name, symbol: brand.symbol,
      total: Number(log.args.value) / 1e6, currency: "USD", proof: "USDC payment " + log.transactionHash,
    });
  }
  // the cursor moves even with no merchants named, so naming one later never buys for old payments
  await change(user.account, (u) => void (u.watchFromBlock = String(to + 1n)));
}

// Addresses this wallet has sent USDC to lately, for the user to name as merchants.
const LOOKBACK = BigInt(process.env.R2S_LOOKBACK_BLOCKS ?? 300_000); // about a week of Base blocks
const SPAN = 50_000n; // the widest log query publicnode answers
const logs = process.env.NEXT_PUBLIC_RPC_URL ? client : createPublicClient({ transport: http("https://base-rpc.publicnode.com") });

export async function recentPayments(account: Address) {
  const named = userOf(account)?.payees ?? {};
  const head = await logs.getBlockNumber();
  const ranges: [bigint, bigint][] = [];
  for (let to = head; to > head - LOOKBACK; to -= SPAN) ranges.push([to - (LOOKBACK < SPAN ? LOOKBACK : SPAN) + 1n, to]);
  const found = await Promise.all(ranges.map(([fromBlock, toBlock]) => logs.getContractEvents({ address: USDC, abi: erc20Abi, eventName: "Transfer", args: { from: account }, fromBlock, toBlock })));
  const paid = new Map<Address, { count: number; usdc: number; block: bigint }>();
  for (const log of found.flat()) {
    const to = getAddress(log.args.to!);
    if (to in named || to === USDC || to === account || (BUYER && to === getAddress(BUYER))) continue;
    const p = paid.get(to) ?? { count: 0, usdc: 0, block: 0n };
    paid.set(to, { count: p.count + 1, usdc: p.usdc + Number(log.args.value) / 1e6, block: log.blockNumber > p.block ? log.blockNumber : p.block });
  }
  return [...paid].sort((a, b) => Number(b[1].block - a[1].block)).slice(0, 6).map(([address, { count, usdc }]) => ({ address, count, usdc }));
}

async function resend(path: string) {
  const r = await fetch("https://api.resend.com/emails/receiving" + path, { headers: { authorization: "Bearer " + process.env.RESEND_API_KEY }, cache: "no-store" });
  if (!r.ok) throw new Error("resend " + r.status);
  return r.json();
}

// the hosted inbox for the forwarding addresses; any other mail server can POST to /api/inbound instead
export async function pullMail() {
  if (!process.env.RESEND_API_KEY) return;
  const { data } = await resend("?limit=100");
  const seen = new Set(read().seenMail);
  for (const mail of data.filter((m: { id: string }) => !seen.has(m.id)).reverse()) {
    try {
      const detail = await resend("/" + mail.id);
      const raw = Buffer.from(await (await fetch(detail.raw.download_url)).arrayBuffer());
      const result = await ingestMail(raw, [...(detail.to ?? []), ...(detail.received_for ?? [])]);
      const why = "proof" in result ? result.proof : "reason" in result ? result.reason : "";
      console.log("mail", mail.id, "dkim", await dkimSummary(raw), "->", result.status, why ?? "");
    } catch (e) {
      console.error("mail", mail.id, (e as Error).message); // not marked seen, so the next tick tries again
      continue;
    }
    await locked(() => {
      const state = read();
      state.seenMail = [...state.seenMail, mail.id].slice(-1000);
      save(state);
    });
  }
}

export async function tick() {
  const live = users().filter(active);
  if (!live.length) return;
  // a few confirmations behind the tip, so a payment is never counted from a dropped block
  const head = (await client.getBlockNumber()) - BigInt(process.env.R2S_CONFIRMATIONS ?? 3);
  const jobs = [...live.map((u) => () => watchWallet(u, head)), ...live.map((u) => () => flush(u.account))];
  // one failing source must not stop the others
  for (const job of jobs) await job().catch((e: Error) => console.error("tick", e.message.split("\n")[0]));
}
