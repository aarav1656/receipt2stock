// A raw RFC 822 receipt -> who sold it, proven by DKIM, and what it cost.
// Nothing here trusts an unsigned header for identity, and a message that proves nothing buys nothing.
import { createHash } from "node:crypto";
import PostalMime from "postal-mime";
import { dkimVerify } from "mailauth/lib/dkim/verify";
import { arc } from "mailauth/lib/arc";
import { merchantFor, within } from "./merchants.mjs";
import { planOf } from "./subscriptions.mjs";

export class Rejected extends Error {}
const reject = (why) => {
  throw new Rejected(why);
};

export const MAX_BYTES = 3_000_000;

export async function dkimSummary(raw) {
  const { results } = await dkimVerify(raw);
  return results.map((r) => r.status.result + " d=" + r.signingDomain).join(", ") || "none";
}
const ARC_SEALERS = ["google.com", "microsoft.com", "outlook.com"]; // mailboxes whose forwarding people use
const SINGLE = ["from", "to", "subject", "date", "message-id", "content-type", "content-transfer-encoding", "mime-version"];

const sha = (s) => createHash("sha256").update(s).digest("hex");

// A second copy of a header sits outside the signature and a mail parser may pick it up.
function onceOnly(raw) {
  const head = raw.toString("latin1").split(/\r?\n\r?\n/, 1)[0];
  const seen = new Set();
  for (const line of head.split(/\r?\n/)) {
    const name = line.match(/^([^\s:]+)[ \t]*:/)?.[1]?.toLowerCase();
    if (!name || !SINGLE.includes(name)) continue;
    if (seen.has(name)) reject("duplicate " + name + " header");
    seen.add(name);
  }
}

const signedHeaders = (result) => (result.signingHeaders?.keys ?? "").toLowerCase().split(":").map((h) => h.trim());
const covers = (result) => !result.canonBodyLengthLimited && ["from", "subject"].every((h) => signedHeaders(result).includes(h));

// Domains for which the mailbox that sealed the chain says DKIM passed when the mail reached it.
export function arcPassDomains(headerValue) {
  const clean = headerValue.replace(/\r?\n[ \t]+/g, " ").replace(/"(?:\\.|[^"\\])*"/g, "").replace(/\([^()]*\)/g, "");
  return clean.split(";").map((p) => p.trim()).filter((p) => /^dkim\s*=\s*pass(\s|$)/i.test(p)).flatMap((p) =>
    [...p.matchAll(/\sheader\.(?:d=|i=[^\s@;]*@)([a-z0-9.-]+)(?=\s|$)/gi)].map((m) => m[1].toLowerCase()),
  );
}

async function proof(raw, brand, resolver) {
  const dkim = await dkimVerify(raw, resolver ? { resolver } : {});
  if (dkim.fromFields !== 1 || dkim.headerFrom.length !== 1) reject("not exactly one sender");
  const direct = dkim.results.find((r) => r.status.result === "pass" && covers(r) && within(r.signingDomain.toLowerCase(), brand.root));
  if (direct) return { via: "dkim", domain: direct.signingDomain.toLowerCase(), result: direct };

  // Some forwarders rewrite mail and break the original signature. The mailbox that received it intact
  // recorded the check and sealed it (ARC), so its seal over this exact body stands in.
  const chain = await arc(dkim.arc, resolver ? { resolver } : {});
  const last = dkim.arc.lastEntry;
  const sealer = String(last?.["arc-seal"]?.parsed?.d?.value ?? "").toLowerCase();
  const ams = chain.signature;
  if (chain.status?.result === "pass" && ARC_SEALERS.includes(sealer) && ams && ams.signingDomain === sealer && covers(ams)) {
    const header = last["arc-authentication-results"];
    const line = String(header.original ?? header.line ?? "");
    // the pass must belong to a signature this message carries from that domain, without a body length limit
    const signers = dkim.results.filter((r) => !r.canonBodyLengthLimited).map((r) => String(r.signingDomain ?? "").toLowerCase());
    const domain = arcPassDomains(line.slice(line.indexOf(":") + 1)).find((d) => within(d, brand.root) && signers.includes(d));
    if (domain) return { via: "arc:" + sealer, domain, result: ams };
  }
  // a DNS hiccup is not a verdict: let the sender deliver again
  if (dkim.results.some((r) => r.status.result === "temperror") || /DNS|ESERVFAIL|ETIMEOUT/i.test(chain.status?.comment ?? "")) throw new Error("could not look up a DKIM key, try again");
  reject("DKIM did not verify for " + brand.root);
}

export function htmlText(html) {
  return html
    .replace(/<(style|script|head)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|div|tr|h\d|li|table|td)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(nbsp|#160|#xa0);/gi, " ")
    .replace(/&(euro|#8364);/gi, "€")
    .replace(/&(pound|#163);/gi, "£")
    .replace(/&#8377;|&#x20b9;/gi, "₹")
    .replace(/&amp;/gi, "&")
    .replace(/&#36;/g, "$");
}
const tidy = (s) => s.replace(/[\u00a0\u202f\u2009]/g, " ").replace(/[\u00ad\u034f\u200b-\u200d\u2060\ufeff]/g, "").replace(/[ \t]+/g, " ").replace(/ ?\r?\n[ \r\n]*/g, "\n").trim();

const NOT_A_PURCHASE = /shipp|dispatch|delivered|delivery|out for|on (its|the|your) way|tracking|password|passcode|verif|security|sign[- ]?in|log[- ]?in|% off|\$\d+ off|\bsale\b|\bdeals?\b|\boffer\b|\bsave\b|declined|failed|unsuccessful|reminder|will (renew|be charged|expire)|price (change|update)/i;
const PURCHASE = /receipt|invoice|\border\b|payment|purchase|billing|statement|\btrip\b|\bride\b|charged|renew|subscri|booking|thank(s| you) for/i;
const REFUND_SUBJECT = /\brefund|\bcancell?(ed|ation)\b|\breversal\b/i;
const REFUND_BODY = /(has|have) been refunded|we(’|'| ha)ve (refunded|cancell?ed your order)|your refund of|refund (total|amount)\b|your order (has been|was) cancell?ed/i;

export function classify(subject, text) {
  if (REFUND_SUBJECT.test(subject) || REFUND_BODY.test(text)) return "refund";
  if (NOT_A_PURCHASE.test(subject) || !PURCHASE.test(subject)) return "other";
  return "receipt";
}

// The order or invoice number groups the mails about one purchase.
export function orderNumber(subject, text) {
  const body = subject + "\n" + text;
  for (const label of ["order", "invoice", "receipt", "booking", "transaction"]) {
    const found = body.match(new RegExp("\\b" + label + "\\s*(?:id|number|num\\.?|no\\.?|#)\\s*[:#]?\\s*#?\\s*((?=[A-Z0-9-]*\\d)[A-Z0-9][A-Z0-9-]{4,39})\\b", "i"));
    if (found) return found[1].toUpperCase();
  }
  return null;
}

const SYMBOLS = {
  "US$": "USD", "CA$": "CAD", "C$": "CAD", "AU$": "AUD", "A$": "AUD", "NZ$": "NZD", "HK$": "HKD", "SG$": "SGD", "S$": "SGD", "MX$": "MXN",
  "R$": "BRL", "RD$": "DOP", "NT$": "TWD", "$": "USD", "€": "EUR", "£": "GBP", "₹": "INR", "Rs.": "INR", "Rs": "INR", "CN¥": "CNY",
  "¥": "JPY", "₩": "KRW", "₦": "NGN", "₱": "PHP", "₫": "VND", "₪": "ILS", "฿": "THB", "₺": "TRY", "zł": "PLN", "Fr.": "CHF",
};
const CODES = new Set(Intl.supportedValuesOf("currency"));
const esc = (s) => s.replace(/[$.]/g, "\\$&");
const CUR = "(?<![A-Za-z])(?:[A-Z]{3}|" + Object.keys(SYMBOLS).sort((a, b) => b.length - a.length).map(esc).join("|") + ")(?![A-Za-z])";
const NUM = "\\d{1,3}(?:[ .,'’]\\d{2,3})*(?:[.,]\\d{1,2})?(?!\\d)|\\d+(?:[.,]\\d{1,2})?";
const MONEY = new RegExp(`(${CUR}) ?(${NUM})|(${NUM}) ?(${CUR})`, "g");
const code = (c) => SYMBOLS[c] ?? (CODES.has(c) ? c : null);

// "1.234,56", "1,234.56", "545,35", "1,490": a final group of one or two digits is the fraction.
export function parseNumber(s) {
  const fraction = s.match(/[.,](\d{1,2})$/);
  const whole = (fraction ? s.slice(0, fraction.index) : s).replace(/\D/g, "");
  return Number(whole + (fraction ? "." + fraction[1] : ""));
}

function moneyIn(chunk) {
  for (const m of chunk.matchAll(MONEY)) {
    const currency = code(m[1] ?? m[4]);
    const total = parseNumber(m[2] ?? m[3]);
    if (currency && total > 0) return { total, currency };
  }
  return null;
}

const STRONG = /grand total|order total|final total|total (charged|paid|due)|amount (charged|paid|due)|you paid|total in [A-Z]{3}|\btotal charged\b/i;
const WEAK = /\btotal\b|\bcharged\b|\bamount\b/i;
const NOT_TOTAL = /sub-?total|saving|saved|discount|reward|point|credit balance|tax total|total tax/i;

// The paid total: a "total charged" line wins, otherwise the last line that says total.
export function findAmount(text) {
  const lines = text.split("\n");
  const hits = (pattern) =>
    lines.flatMap((line, i) => {
      const at = line.search(pattern);
      if (at < 0 || NOT_TOTAL.test(line)) return [];
      const inCode = line.match(/total in ([A-Z]{3})\s*:?\s*([\d.,' ]+\d)/i);
      if (inCode && CODES.has(inCode[1])) return [{ currency: inCode[1], total: parseNumber(inCode[2].trim()) }];
      const found = moneyIn(line.slice(at)) ?? moneyIn(lines.slice(i + 1, i + 3).join(" ")) ?? moneyIn(line);
      return found ? [found] : [];
    });
  return hits(STRONG)[0] ?? hits(WEAK).at(-1) ?? null;
}

// raw: Buffer of the whole message. Returns the receipt, or throws Rejected with the reason.
export async function readMail(raw, { resolver, maxAgeDays = 14, now = Date.now() } = {}) {
  if (!raw.length || raw.length > MAX_BYTES) reject("message is empty or too large");
  onceOnly(raw);
  const mime = await PostalMime.parse(raw);
  const from = mime.from?.address?.toLowerCase() ?? "";
  const brand = merchantFor(from);
  if (!brand) reject("not a merchant on the list: " + (from.split("@")[1] ?? "no sender"));

  const { via, domain, result } = await proof(raw, brand, resolver);
  const signed = signedHeaders(result);
  const subject = tidy(mime.subject ?? "");
  const plain = tidy(mime.text ?? "");
  const html = tidy(htmlText(mime.html ?? ""));
  const messageId = signed.includes("message-id") ? mime.messageId?.trim() || null : null;

  const signedAt = result.signTime ? Date.parse(result.signTime) : NaN;
  const sentAt = Number.isFinite(signedAt) ? signedAt : Date.parse(mime.date ?? "");
  if (!(now - sentAt < maxAgeDays * 86_400_000)) reject("older than " + maxAgeDays + " days");

  // Gmail asks the new forwarding address to confirm before it forwards anything
  if (from === "forwarding-noreply@google.com") reject("not a purchase");

  const amount = findAmount(plain) ?? findAmount(html);
  const body = plain + "\n" + html;
  const kind = classify(subject, body);
  const order = orderNumber(subject, body);
  // one purchase, one key: the order number, else the signed Message-ID, else the signed content itself
  const identity = order ? "order:" + order : messageId ? "mid:" + messageId : "body:" + [result.bodyHash, from, subject, mime.to?.[0]?.address].join("|");
  return {
    brand: brand.name,
    symbol: brand.symbol,
    domain,
    via,
    kind,
    subject: subject.slice(0, 120),
    amount,
    order,
    sent: sentAt,
    ...planOf(brand.name, subject, body),
    key: "0x" + sha(brand.root + "|" + identity),
  };
}

// Gmail's forwarding confirmation, verified like any receipt, so the app can show the code to the user.
export async function readConfirmation(raw, { resolver } = {}) {
  onceOnly(raw);
  const mime = await PostalMime.parse(raw);
  if (mime.from?.address?.toLowerCase() !== "forwarding-noreply@google.com") return null;
  await proof(raw, { root: "google.com" }, resolver);
  const text = (mime.text ?? "") + "\n" + (mime.subject ?? "");
  const link = text.match(/https:\/\/mail(-settings)?\.google\.com\/mail\/vf-[^\s>"]+/)?.[0] ?? null;
  const confirm = (mime.subject ?? "").match(/#(\d{6,12})/)?.[1] ?? null;
  return { link, code: confirm };
}
