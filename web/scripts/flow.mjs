// The user's side of the product, scripted: a Coinbase Smart Wallet grants the agent a weekly USDC allowance and
// sends receipts to the running app. Same code on a fork (e2e-anvil.mjs) and on mainnet (live-buy.mjs).
import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { createWalletClient, parseAbi } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { toCoinbaseSmartAccount } from "viem/account-abstraction";
import { base } from "viem/chains";
import { sessionMessage } from "../src/lib/session-message.mjs";
import { USDC } from "../src/lib/route.mjs";

const PERMISSIONS = "0xf85210B21cC50302F477BA56686d2019dC9b67Ad";
const erc20 = parseAbi(["function transfer(address,uint256) returns (bool)", "function balanceOf(address) view returns (uint256)"]);
const stockAbi = parseAbi(["function balanceOfUI(address) view returns (uint256)"]);

// agent pays gas and tops the user's wallet up to `fund` USDC base units
export async function run({ chain, transport, agent, userKey, app, spender, receipts, fund, pct = 20 }) {
  const wallet = createWalletClient({ chain: base, transport });
  const mined = async (hash) => assert.equal((await chain.waitForTransactionReceipt({ hash })).status, "success", hash);
  const usdcOf = (address) => chain.readContract({ address: USDC, abi: erc20, functionName: "balanceOf", args: [address] });

  const smart = await toCoinbaseSmartAccount({ client: chain, owners: [privateKeyToAccount(userKey), PERMISSIONS], version: "1.1" });
  console.log("user smart wallet", smart.address);
  if (!(await smart.isDeployed())) {
    const { factory, factoryData } = await smart.getFactoryArgs();
    await mined(await wallet.sendTransaction({ account: agent, to: factory, data: factoryData }));
  }
  const have = await usdcOf(smart.address);
  if (have < fund) await mined(await wallet.writeContract({ account: agent, address: USDC, abi: erc20, functionName: "transfer", args: [smart.address, fund - have] }));

  const expires = Date.now() + 86_400_000;
  const signature = await smart.signMessage({ message: sessionMessage(new URL(app).host, smart.address, expires) });
  const { session, error } = await (await fetch(app + "/api/session", { method: "POST", body: JSON.stringify({ account: smart.address, expires, signature }) })).json();
  assert.ok(session, error);

  const permission = { account: smart.address, spender, token: USDC, allowance: "10000000", period: 604800, start: Number((await chain.getBlock()).timestamp) - 60, end: 281474976710655, salt: "1", extraData: "0x" };
  const types = "account:address spender:address token:address allowance:uint160 period:uint48 start:uint48 end:uint48 salt:uint256 extraData:bytes";
  const permissionSignature = await smart.signTypedData({
    domain: { name: "Spend Permission Manager", version: "1", chainId: 8453, verifyingContract: PERMISSIONS },
    types: { SpendPermission: types.split(" ").map((f) => ({ name: f.split(":")[0], type: f.split(":")[1] })) },
    primaryType: "SpendPermission",
    message: { ...permission, allowance: BigInt(permission.allowance), salt: 1n },
  });

  const grant = { session, permission, signature: permissionSignature };
  const post = async (path, headers = {}) => {
    const image = "data:image/jpeg;base64," + readFileSync(path).toString("base64");
    const r = await fetch(app + "/api/receipt", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify({ image, pct, cap: 5, ...grant }) });
    return { code: r.status, body: await r.json() };
  };

  const usBlocked = await post(receipts[0], { "x-vercel-ip-country": "US" });
  assert.equal(usBlocked.code, 451, "US request must be blocked");
  console.log("US request:", usBlocked.code, usBlocked.body.error);

  let bought = 0;
  for (const path of receipts) {
    const before = await usdcOf(smart.address);
    const { code, body } = await post(path);
    console.log("\n" + path, code, JSON.stringify(body, null, 1));
    if (body.status === "no-market") {
      assert.equal(await usdcOf(smart.address), before, "a refused buy must not spend");
      console.log("refused, nothing spent:", body.reason);
      continue;
    }
    assert.equal(body.status, "bought");
    bought++;
    const ui = await chain.readContract({ address: body.stock, abi: stockAbi, functionName: "balanceOfUI", args: [smart.address] });
    const after = await usdcOf(smart.address);
    assert.ok(ui > 0n, "balanceOfUI must increase");
    assert.equal(before - after, BigInt(Math.round(body.usdc * 1e6)));
    console.log("balanceOfUI", ui, "USDC", before, "->", after);

    const again = await post(path);
    assert.equal(again.body.status, "already", "the same receipt must not buy twice: " + JSON.stringify(again.body));
    console.log("same receipt again:", again.body.status);

    const card = await (await fetch(app + "/c/" + body.tx)).text();
    assert.match(card, /and now own/);
    const png = await fetch(app + "/c/" + body.tx + "/opengraph-image");
    assert.equal(png.headers.get("content-type"), "image/png");
    if (process.env.CARD_OUT) writeFileSync(process.env.CARD_OUT, Buffer.from(await png.arrayBuffer()));
    console.log("share card:", card.match(/<title>(.*?)<\/title>/)[1], app + "/c/" + body.tx);
  }
  assert.ok(bought > 0, "nothing was bought");
}
