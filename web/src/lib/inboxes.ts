// Connected mailboxes: connect, read, disconnect. Gmail messages go through the same DKIM path as forwarded mail.
import { change, ingestRaw, join, userOf, users, type Linked } from "./engine";
import { drop, finish, messageIds, rawMessage, reader } from "./inbox.mjs";
import type { Address } from "viem";

const SEEN = 5000;
const same = (a?: Linked, b?: Linked) => !!a && !!b && a.token === b.token && a.connection === b.connection;

export async function connect(account: Address, back: { nonce: string; query: URLSearchParams; redirect: string }) {
  const grant = await finish(account, back);
  await join(account);
  // switching to another mailbox ends the grant on the old one (same mailbox: Google would end the new grant too)
  const old = userOf(account)?.linked?.gmail;
  if (old && old.email !== grant.email) await drop(old).catch((e: Error) => console.warn("inbox replace", e.message));
  await change(account, (user) => {
    const gmail: Linked = { ...grant, connectedAt: Date.now(), state: "scanning", scanned: 0, seen: [] };
    user.linked = { ...user.linked, gmail };
  });
}

export async function disconnect(account: string) {
  const gmail = userOf(account)?.linked?.gmail;
  if (!gmail) return;
  await drop(gmail);
  await change(account, (user) => void delete user.linked?.gmail);
}

declare global {
  var __r2sScans: Map<string, Promise<void>> | undefined;
}
const scans = (globalThis.__r2sScans ??= new Map());

// One scan per mailbox at a time; a second caller waits for the running one.
export function sync(account: string): Promise<void> {
  const key = account.toLowerCase();
  let running = scans.get(key);
  if (!running) scans.set(key, (running = scan(key).finally(() => scans.delete(key))));
  return running;
}
export const scanning = (account: string) => scans.has(account.toLowerCase());

async function scan(account: string) {
  const start = Date.now();
  const gmail = userOf(account)?.linked?.gmail;
  if (!gmail) return;
  // false once the user disconnected or reconnected while this scan ran
  const mine = () => same(userOf(account)?.linked?.gmail, gmail);
  const save = (patch: Partial<Linked>) => change(account, (user) => void (same(user.linked?.gmail, gmail) && Object.assign(user.linked!.gmail!, patch)));
  const seen = new Set(gmail.seen);
  let scanned = gmail.scanned;
  let failure: Error | undefined;
  try {
    const get = await reader(account, gmail);
    const ids = (await messageIds(get, gmail.lastSyncAt)).filter((id) => !seen.has(id));
    for (let i = 0; i < ids.length && mine(); i += 5) {
      const batch = ids.slice(i, i + 5);
      const raws = await Promise.all(batch.map((id) => rawMessage(get, id).catch((e: Error) => e)));
      for (const [n, raw] of raws.entries()) {
        try {
          if (raw instanceof Error) throw raw;
          await ingestRaw(account, raw, { source: "inbox", connectedAt: gmail.connectedAt });
          seen.add(batch[n]);
          scanned++;
        } catch (e) {
          failure = e as Error; // not marked seen, so the next scan tries it again
        }
      }
      await save({ scanned, seen: [...seen].slice(-SEEN) });
    }
  } catch (e) {
    failure = e as Error;
  }
  const error = failure?.message.split("\n")[0].slice(0, 160);
  if (error) console.warn("inbox scan", error);
  await save(failure ? { state: "error", error } : { state: "live", error: undefined, lastSyncAt: start });
}

export async function syncAll() {
  // one failing mailbox must not stop the others
  for (const user of users()) if (user.linked?.gmail) await sync(user.account).catch((e: Error) => console.error("inbox scan", e.message.split("\n")[0]));
}
