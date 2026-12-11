// The user's side of the product, scripted: sign in, grant the agent a weekly USDC allowance, get a forwarding
// address. A Coinbase Smart Wallet signs a Spend Permission; with eoa, a plain wallet approves USDC and sets a weekly
// limit onchain. Used on a fork (e2e-anvil.mjs) and on mainnet (live-buy.mjs).
import assert from "node:assert/strict";
import { createWalletClient, encodeFunctionData, parseAbi } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { toCoinbaseSmartAccount } from "viem/account-abstraction";
import { base } from "viem/chains";
import { sessionMessage } from "../src/lib/session-message.mjs";
import { USDC } from "../src/lib/route.mjs";

const PERMISSIONS = "0xf85210B21cC50302F477BA56686d2019dC9b67Ad";
export const erc20 = parseAbi(["function transfer(address,uint256) returns (bool)", "function balanceOf(address) view returns (uint256)", "function approve(address,uint256) returns (bool)"]);
export const limitAbi = parseAbi(["function setWeeklyLimit(uint256)", "function spendable(address) view returns (uint256)"]);

// agent pays gas and tops the user's wallet up to `fund` USDC base units
export async function onboard({ chain, transport, agent, userKey, app, spender, fund, settings, eoa }) {
  const wallet = createWalletClient({ chain: base, transport });
  const mined = async (hash) => assert.equal((await chain.waitForTransactionReceipt({ hash })).status, "success", hash);
  const usdcOf = (address) => chain.readContract({ address: USDC, abi: erc20, functionName: "balanceOf", args: [address] });

  const owner = privateKeyToAccount(userKey);
  const smart = eoa ? null : await toCoinbaseSmartAccount({ client: chain, owners: [owner, PERMISSIONS], version: "1.1" });
  const address = smart ? smart.address : owner.address;
  console.log("user", smart ? "smart wallet" : "browser wallet (EOA)", address);
  if (smart && !(await smart.isDeployed())) {
    const { factory, factoryData } = await smart.getFactoryArgs();
    await mined(await wallet.sendTransaction({ account: agent, to: factory, data: factoryData }));
  }
  const have = await usdcOf(address);
  if (have < fund) await mined(await wallet.writeContract({ account: agent, address: USDC, abi: erc20, functionName: "transfer", args: [address, fund - have] }));

  const signer = smart ?? owner;
  const expires = Date.now() + 86_400_000;
  const signature = await signer.signMessage({ message: sessionMessage(new URL(app).host, address, expires) });
  const { session, error } = await (await fetch(app + "/api/session", { method: "POST", body: JSON.stringify({ account: address, expires, signature }) })).json();
  assert.ok(session, error);

  const weekly = 10_000_000n;
  let grant, permission, permissionSignature;
  if (smart) {
    permission = { account: address, spender, token: USDC, allowance: String(weekly), period: 604800, start: Number((await chain.getBlock()).timestamp) - 60, end: 281474976710655, salt: "1", extraData: "0x" };
    const types = "account:address spender:address token:address allowance:uint160 period:uint48 start:uint48 end:uint48 salt:uint256 extraData:bytes";
    permissionSignature = await smart.signTypedData({
      domain: { name: "Spend Permission Manager", version: "1", chainId: 8453, verifyingContract: PERMISSIONS },
      types: { SpendPermission: types.split(" ").map((f) => ({ name: f.split(":")[0], type: f.split(":")[1] })) },
      primaryType: "SpendPermission",
      message: { ...permission, allowance: weekly, salt: 1n },
    });
    grant = { permission, signature: permissionSignature };
  } else {
    await mined(await wallet.writeContract({ account: owner, address: USDC, abi: erc20, functionName: "approve", args: [spender, weekly * 52n] }));
    await mined(await wallet.writeContract({ account: owner, address: spender, abi: limitAbi, functionName: "setWeeklyLimit", args: [weekly] }));
    grant = { allowance: true };
  }

  // a USDC payment from the user's own wallet, as in a shop
  const pay = async (to, units) =>
    mined(await wallet.writeContract(smart
      ? { account: owner, address, abi: parseAbi(["function execute(address,uint256,bytes) payable"]), functionName: "execute", args: [USDC, 0n, encodeFunctionData({ abi: erc20, functionName: "transfer", args: [to, units] })] }
      : { account: owner, address: USDC, abi: erc20, functionName: "transfer", args: [to, units] }));

  const api = async (method, body, headers = {}, query = "") => {
    const r = await fetch(app + "/api/user" + (method === "GET" ? "?account=" + address + query : ""), {
      method, headers: { "x-session": session, ...headers }, body: body && JSON.stringify({ account: address, ...body }),
    });
    return { code: r.status, body: await r.json() };
  };
  const registered = await api("POST", { ...grant, settings });
  assert.equal(registered.code, 200, JSON.stringify(registered.body));
  const email = registered.body.user.email;
  console.log("forwarding address", email);

  // what a mail server does with a forwarded message
  const deliver = async (raw) => (await fetch(app + "/api/inbound?to=" + encodeURIComponent(email), { method: "POST", headers: { "content-type": "message/rfc822" }, body: raw })).json();

  return { address, owner, session, email, api, deliver, usdcOf, mined, pay };
}
