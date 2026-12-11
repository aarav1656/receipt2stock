// The user's side of the product, scripted: a Coinbase Smart Wallet signs in, grants the agent a weekly USDC
// allowance, and gets a forwarding address. Used on a fork (e2e-anvil.mjs) and on mainnet (live-buy.mjs).
import assert from "node:assert/strict";
import { createWalletClient, parseAbi } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { toCoinbaseSmartAccount } from "viem/account-abstraction";
import { base } from "viem/chains";
import { sessionMessage } from "../src/lib/session-message.mjs";
import { USDC } from "../src/lib/route.mjs";

const PERMISSIONS = "0xf85210B21cC50302F477BA56686d2019dC9b67Ad";
export const erc20 = parseAbi(["function transfer(address,uint256) returns (bool)", "function balanceOf(address) view returns (uint256)"]);

// agent pays gas and tops the user's wallet up to `fund` USDC base units
export async function onboard({ chain, transport, agent, userKey, app, spender, fund, settings }) {
  const wallet = createWalletClient({ chain: base, transport });
  const mined = async (hash) => assert.equal((await chain.waitForTransactionReceipt({ hash })).status, "success", hash);
  const usdcOf = (address) => chain.readContract({ address: USDC, abi: erc20, functionName: "balanceOf", args: [address] });

  const owner = privateKeyToAccount(userKey);
  const smart = await toCoinbaseSmartAccount({ client: chain, owners: [owner, PERMISSIONS], version: "1.1" });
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

  const api = async (method, body, headers = {}, query = "") => {
    const r = await fetch(app + "/api/user" + (method === "GET" ? "?account=" + smart.address + query : ""), {
      method, headers: { "x-session": session, ...headers }, body: body && JSON.stringify({ account: smart.address, ...body }),
    });
    return { code: r.status, body: await r.json() };
  };
  const registered = await api("POST", { permission, signature: permissionSignature, settings });
  assert.equal(registered.code, 200, JSON.stringify(registered.body));
  const email = registered.body.user.email;
  console.log("forwarding address", email);

  // what a mail server does with a forwarded message
  const deliver = async (raw) => (await fetch(app + "/api/inbound?to=" + encodeURIComponent(email), { method: "POST", headers: { "content-type": "message/rfc822" }, body: raw })).json();

  return { smart, owner, email, api, deliver, usdcOf, mined, wallet, session, permission, permissionSignature };
}
