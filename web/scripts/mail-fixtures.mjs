// Real merchant emails with their original DKIM signatures, published by their recipients in public repositories.
// Downloaded on demand at a pinned commit, checked by hash, kept out of git (they carry people's addresses).
//   node scripts/mail-fixtures.mjs
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const dir = new URL("../test/mail/", import.meta.url);
const FIXTURES = {
  // Apple invoice, CHF 3.00 (MIT repository)
  apple: ["bwagner/gi/f0cc0855a26ede14ba0abd52304126d53237eeda/tests/emails/apple_Your_invoice_from_Apple..eml", "41ab26fa2ad46b01d6d183e5a27338dd2eb921cece0e678c56a6352ece80c7a7"],
  // DoorDash order confirmation, USD 61.26
  doordash: ["ennucore/doordash-wrapped/54594cbabf496f14f9abbdc556265f81f511b05e/Order%20Confirmation%20for%20Lev%20from%20Bimi%20Poke.eml", "cc15235b5053846ed8162c110bf1820e60284dc118eb2d7c77d0386f5f8b389b"],
  // AWS billing statement, EUR 545,35. Amazon has rotated the DKIM key since; Google's ARC seal still verifies.
  aws: ["juanre/mail-flow/332a8f8f697eb694f19dfd464a8ba927facfc853/tests/res/amazon_invoice.eml", "7e9c4c119ba01ef62f44dfd12fc785480740b2ea0f64ef7d08112ab84a6d3477"],
};

export async function fixture(name) {
  const [path, sha] = FIXTURES[name];
  const file = new URL(name + ".eml", dir);
  if (!existsSync(file)) {
    const r = await fetch("https://raw.githubusercontent.com/" + path);
    if (!r.ok) throw new Error(name + " " + r.status);
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, Buffer.from(await r.arrayBuffer()));
  }
  const raw = readFileSync(file);
  if (createHash("sha256").update(raw).digest("hex") !== sha) throw new Error(name + ": fixture changed");
  return raw;
}

if (process.argv[1]?.endsWith("mail-fixtures.mjs")) for (const name of Object.keys(FIXTURES)) console.log(name, (await fixture(name)).length, "bytes");
