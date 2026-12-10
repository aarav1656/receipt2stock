// node scripts/route.mjs <stock> <usdcIn> <sender> <recipient>   prints router calldata (used by the Foundry fork test)
import { quote, swapCalldata } from "../src/lib/route.mjs";

const [stock, usdcIn, sender, recipient] = process.argv.slice(2);
const q = await quote(stock, usdcIn);
if (!q) throw new Error("no route for " + stock);
process.stdout.write(await swapCalldata(q.summary, sender, recipient));
