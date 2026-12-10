// node scripts/try-receipt.mjs <image|text file>   runs the vision step alone
import { readFileSync } from "node:fs";
import { extract } from "../src/lib/receipt.mjs";

const path = process.argv[2];
const mime = /\.png$/i.test(path) ? "image/png" : "image/jpeg";
const input = /\.(jpe?g|png)$/i.test(path) ? { image: `data:${mime};base64,${readFileSync(path).toString("base64")}` } : { text: readFileSync(path, "utf8") };
console.log(await extract(input));
