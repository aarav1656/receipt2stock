// One tap inbox connect, then merchant receipts read raw from the mailbox, so the merchant's own DKIM signature
// verifies with no forwarding hop in between. Two ways in, picked by R2S_GMAIL_PROVIDER:
//   google (default)  our own OAuth client with gmail.readonly; the refresh token is kept encrypted here
//   composio          Composio's Google app holds the grant, which carries full mail access; off unless chosen
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { BRANDS, within } from "./merchants.mjs";

export const SCOPE = "https://www.googleapis.com/auth/gmail.readonly";

const key = () => Buffer.from(process.env.R2S_TOKEN_KEY ?? "", "hex");
export const mode = () => (process.env.R2S_GMAIL_PROVIDER === "composio" ? "composio" : "google");
export function providers() {
  const env = process.env;
  const ready = mode() === "composio" ? env.COMPOSIO_API_KEY && env.COMPOSIO_GMAIL_AUTH_CONFIG : env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && key().length === 32;
  return ready && env.SESSION_SECRET ? ["gmail"] : [];
}

// Senders worth opening. A brand whose domain also carries other people's text is searched by its billing addresses only.
const LOCALS = ["billing", "receipt", "receipts", "invoice", "invoices", "noreply", "no-reply", "payment", "payments", "advertise-noreply",
  "microsoft-noreply", "googleplay-noreply", "googlestore-noreply", "payments-noreply", "googleone-noreply"];
export function senders() {
  const domains = BRANDS.filter((b) => !b.senders).flatMap((b) => b.domains);
  const roots = domains.filter((d) => !domains.some((o) => o !== d && within(d, o)));
  const addresses = BRANDS.filter((b) => b.senders).flatMap((b) => b.domains.flatMap((d) => LOCALS.filter((l) => b.senders.test(l)).map((l) => l + "@" + d)));
  return [...new Set([...roots, ...addresses])];
}
// the words a purchase or a refund carries in its subject; mail without one never counts, so it is never fetched
const SUBJECTS = "receipt receipts invoice invoices order orders payment purchase billing statement trip ride charged renew renewal renewed subscription subscribed booking thank thanks refund refunded cancelled canceled cancellation reversal";

// since: when the last scan started (ms). Without it, the first scan reads the last 12 months.
export function queries(since, size = 20) {
  const when = since ? "after:" + Math.floor(since / 1000 - 3600) : "newer_than:365d";
  const list = senders();
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push("from:{" + list.slice(i, i + size).join(" ") + "} subject:{" + SUBJECTS + "} " + when);
  return out;
}

// the refresh token is the only secret kept, encrypted with a key that lives outside the state file
export function seal(text) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), body].map((b) => b.toString("base64url")).join(".");
}
export function open(sealed) {
  const [iv, tag, body] = sealed.split(".").map((s) => Buffer.from(s, "base64url"));
  const d = createDecipheriv("aes-256-gcm", key(), iv, { authTagLength: 16 });
  d.setAuthTag(tag);
  return Buffer.concat([d.update(body), d.final()]).toString("utf8");
}

// The OAuth state names the wallet that started the connection. The nonce also sits in a cookie of that browser,
// so a consent link sent to someone else cannot attach their mailbox to the sender's wallet.
const mac = (secret, body) => createHmac("sha256", secret).update("inbox-state|" + body).digest("base64url");
export function signState(secret, account, nonce, expires) {
  const body = [account.toLowerCase(), nonce, expires].join(".");
  return body + "." + mac(secret, body);
}
export function parseState(secret, state, now = Date.now()) {
  const [account, nonce, expires, tag] = String(state ?? "").split(".");
  if (!tag || !(Number(expires) > now)) return null;
  const want = Buffer.from(mac(secret, [account, nonce, expires].join(".")));
  return tag.length === want.length && timingSafeEqual(Buffer.from(tag), want) ? { account, nonce } : null;
}
export function readState(secret, state, cookie, now = Date.now()) {
  const s = parseState(secret, state, now);
  return s && cookie && s.nonce === cookie ? s.account : null;
}

// the BASE variables point the provider calls at the end to end test's mail server
const oauth = () => process.env.R2S_GOOGLE_BASE || "https://oauth2.googleapis.com";
const gmailApi = () => (process.env.R2S_GOOGLE_BASE || "https://gmail.googleapis.com") + "/gmail/v1/users/me/";
const ENDED = "Google access ended. Connect your inbox again.";

async function token(params) {
  const r = await fetch(oauth() + "/token", { method: "POST", body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET, ...params }) });
  const data = await r.json().catch(() => ({}));
  if (data.error === "invalid_grant") throw new Error(ENDED);
  if (!r.ok || !data.access_token) throw new Error("Google sign in answered " + (data.error ?? r.status));
  return data;
}

async function composio(method, path, body) {
  const r = await fetch((process.env.R2S_COMPOSIO_BASE || "https://backend.composio.dev") + "/api/v3.1" + path, {
    method, headers: { "x-api-key": process.env.COMPOSIO_API_KEY, "content-type": "application/json" }, body: body && JSON.stringify(body), cache: "no-store",
  });
  if (r.status === 404 && method === "DELETE") return {};
  if (!r.ok) throw Object.assign(new Error("Gmail connection service answered " + r.status), { status: r.status });
  return r.json();
}
const userId = (account) => "r2s-" + createHash("sha256").update(account.toLowerCase()).digest("hex").slice(0, 32);

// Gmail meters reads per user per minute and says so with 403 rateLimitExceeded as well as 429.
export const retryable = (status, data) => status === 429 || status >= 500 || (status === 403 && /rateLimitExceeded/i.test(JSON.stringify(data)));
const WAITS = [2, 5, 15, 30, 60]; // seconds, long enough for the minute window to reset

// retries what Gmail asks to be retried; answers the parsed body
async function patient(call) {
  const unit = Number(process.env.R2S_RETRY_MS) || 1000;
  for (let i = 0; ; i++) {
    const { status, data } = await call();
    if (status >= 200 && status < 300) return data;
    if (status === 401) throw new Error(ENDED);
    if (i >= WAITS.length || !retryable(status, data)) throw new Error("Gmail answered " + status);
    await new Promise((f) => setTimeout(f, WAITS[i] * unit));
  }
}
const direct = (access) => (path) =>
  patient(async () => {
    const r = await fetch(gmailApi() + path, { headers: { authorization: "Bearer " + access }, cache: "no-store" });
    return { status: r.status, data: await r.json().catch(() => null) };
  });
const proxied = (account, connection) => (path) =>
  patient(() => composio("POST", "/tools/execute/proxy", { connected_account_id: connection, user_id: userId(account), method: "GET", endpoint: "https://gmail.googleapis.com/gmail/v1/users/me/" + path }));

// A function that reads this mailbox: (path under users/me/) -> JSON
export async function reader(account, linked) {
  if (linked.connection) return proxied(account, linked.connection);
  return direct((await token({ refresh_token: open(linked.token), grant_type: "refresh_token" })).access_token);
}

// Composio links waiting for the browser to come back, by nonce.
// ponytail: in memory, the app is one instance; a restart makes the user press Connect again
const pending = () => (globalThis.__r2sPending ??= new Map());

export async function begin(account, { nonce, state, redirect }) {
  if (mode() === "google") {
    return "https://accounts.google.com/o/oauth2/v2/auth?" + new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID, redirect_uri: redirect, response_type: "code", scope: SCOPE, access_type: "offline", prompt: "consent", state });
  }
  const link = await composio("POST", "/connected_accounts/link", { auth_config_id: process.env.COMPOSIO_GMAIL_AUTH_CONFIG, user_id: userId(account), callback_url: redirect + "?state=" + encodeURIComponent(state) });
  pending().set(nonce, { account, connection: link.connected_account_id });
  return link.redirect_url;
}

// The consent came back in a browser that did not start it. A Composio grant now exists under the starter's
// request, so it is deleted before the starter can claim it.
export async function abandon(nonce) {
  const link = pending().get(nonce);
  pending().delete(nonce);
  if (link) await composio("DELETE", "/connected_accounts/" + link.connection);
}

// query: the callback's parameters. Returns what to store for the mailbox.
export async function finish(account, { nonce, query, redirect }) {
  if (mode() === "google") {
    const code = query.get("code");
    if (!code) throw new Error("Google access was not allowed, so nothing was connected.");
    const grant = await token({ code, redirect_uri: redirect, grant_type: "authorization_code" });
    // Google lets the user untick the mail permission on its screen
    if (!grant.scope?.includes("gmail.readonly")) throw new Error("Reading your mail was not allowed. Connect again and keep Gmail ticked.");
    if (!grant.refresh_token) throw new Error("Google did not grant ongoing access. Connect again.");
    const { emailAddress } = await direct(grant.access_token)("profile");
    return { email: emailAddress, token: seal(grant.refresh_token) };
  }
  const link = pending().get(nonce);
  pending().delete(nonce);
  // the connection id in the address bar is not proof of anything: only the one this server asked for counts
  if (!link || link.account.toLowerCase() !== account.toLowerCase() || query.get("connected_account_id") !== link.connection || query.get("status") !== "success") {
    if (link) await composio("DELETE", "/connected_accounts/" + link.connection);
    throw new Error("Google access was not allowed, so nothing was connected.");
  }
  const { status } = await composio("GET", "/connected_accounts/" + link.connection);
  if (status !== "ACTIVE") throw new Error("Google access was not allowed, so nothing was connected.");
  const { emailAddress } = await proxied(account, link.connection)("profile");
  return { email: emailAddress, connection: link.connection };
}

// Ends our access: revokes our own grant at Google, or deletes the Composio connection and its tokens.
export async function drop(linked) {
  if (linked.connection) return void (await composio("DELETE", "/connected_accounts/" + linked.connection));
  const r = await fetch(oauth() + "/revoke", { method: "POST", body: new URLSearchParams({ token: open(linked.token) }) });
  // 400 means Google already ended this grant
  if (!r.ok && r.status !== 400) throw new Error("Google did not end the access, try again");
}

export const rawMessage = async (get, id) => Buffer.from((await get("messages/" + id + "?format=raw")).raw, "base64url");

// Message ids to read, oldest first, so a purchase is seen before its refund. The newest `max` when there are more.
export async function messageIds(get, since, max = Number(process.env.R2S_INBOX_MAX) || 1000) {
  const ids = new Set();
  for (const q of queries(since)) {
    let page = "";
    let found = 0;
    do {
      const d = await get("messages?maxResults=500&q=" + encodeURIComponent(q) + (page && "&pageToken=" + page));
      for (const m of d.messages ?? []) ids.add(m.id);
      found += d.messages?.length ?? 0;
      page = d.nextPageToken ?? "";
    } while (page && found < max);
  }
  // Gmail ids are hex numbers that grow with time
  const order = (a, b) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0);
  return [...ids].sort(order).slice(-max);
}
