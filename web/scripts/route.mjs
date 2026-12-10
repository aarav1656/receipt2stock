// node scripts/route.mjs <stock> <usdcIn> <sender> <recipient>   prints router calldata (used by the Foundry fork test)
import { quote, swapCalldata } from "../src/lib/route.mjs";

const [stock, usdcIn, sender, recipient] = process.argv.slice(2);
const q = await quote(stock, usdcIn);
// "0x" tells the test there is no fair route for this token right now
process.stdout.write(q ? await swapCalldata(q.summary, sender, recipient) : "0x");
