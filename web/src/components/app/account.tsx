"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAccount, useDisconnect, useSignMessage, useSwitchChain, useWriteContract } from "wagmi";
import { erc20Abi, type Address, type Hex } from "viem";
import { spendPermissionManagerAbi, spendPermissionManagerAddress } from "@/lib/spm";
import { BUYER, DATA_SUFFIX, USDC, buyerAbi, client } from "@/lib/chain";
import { sessionMessage } from "@/lib/session-message.mjs";
import type { Settings } from "@/lib/engine";
import type { Permission } from "@/lib/execute";

export type Item = {
  key: string; at: number; source: string; status: string; merchant: string; symbol?: string; units?: string; total?: number; currency?: string;
  proof?: string; note?: string; usd?: number; tx?: string; shares?: number; link?: string; code?: string; plan?: string; yearly?: boolean; sent?: number;
};
export type Provider = "gmail" | "outlook";
export type Inbox = { provider: Provider; email: string; connectedAt: number; lastSyncAt?: number; state: "scanning" | "live" | "error"; scanned: number; error?: string };
export type Year = { since: number; totalUsd: number; purchases: number; merchants: { merchant: string; symbol: string; count: number; totalUsd: number; lastAt: number }[] };
export type User = {
  email: string; active: boolean; settings: Settings; payees: Record<string, string>; items: Item[];
  sources?: { inboxes: Inbox[]; forward: { address: string }; providers?: Provider[]; access?: "full" | "read" }; year?: Year;
};
export type Payment = { address: string; count: number; usdc: number };
export type Grant = { session: string; permission?: Permission };

export const DEFAULTS: Settings = { mode: "flat", flat: 1, pct: 10, cap: 5, threshold: 1 };
const key = (a: string) => "receipt2stock:" + a.toLowerCase();

async function api<T>(path: string, session: string, method = "GET", body?: object): Promise<T> {
  const r = await fetch(path, { method, headers: { "x-session": session }, body: body && JSON.stringify(body) });
  const data = await r.json().catch(() => null);
  if (!r.ok || !data) throw Object.assign(new Error(data?.error ?? path.split("?")[0] + " answered " + r.status), { status: r.status });
  return data as T;
}

function useAccountState() {
  const { address, connector, status } = useAccount();
  const { disconnect } = useDisconnect();
  const { switchChainAsync } = useSwitchChain();
  const { signMessageAsync } = useSignMessage();
  const { writeContractAsync } = useWriteContract();
  const [mounted, setMounted] = useState(false);
  const [stored, setStored] = useState<{ for?: Address; grant: Grant | null }>({ grant: null });
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  useEffect(() => setMounted(true), []);
  useEffect(() => {
    const saved = address ? localStorage.getItem(key(address)) : null;
    setStored({ for: address, grant: saved ? (JSON.parse(saved) as Grant) : null });
    setError("");
  }, [address]);
  const grant = stored.for === address ? stored.grant : null;
  const keep = (a: Address, next: Grant | null) => {
    if (next) localStorage.setItem(key(a), JSON.stringify(next));
    else localStorage.removeItem(key(a));
    setStored({ for: a, grant: next });
  };

  const server = useQuery({
    queryKey: ["user", address, grant?.session],
    queryFn: () => api<{ user: User | null }>("/api/user?account=" + address, grant!.session).then((d) => d.user),
    enabled: !!address && !!grant,
    refetchInterval: (q) => (q.state.data?.sources?.inboxes.some((i) => i.state === "scanning") ? 2000 : 8000),
    retry: false,
  });
  // an expired or foreign session asks for a new signature instead of showing a dead page
  useEffect(() => {
    if (address && (server.error as { status?: number } | null)?.status === 401) keep(address, null);
  }, [server.error]);
  const user = grant ? server.data : undefined;

  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message.split("\n")[0]);
    }
    setBusy("");
  }

  const mined = async (hash: Hex) => {
    const receipt = await client.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new Error("that transaction reverted, try again");
  };

  const sign = async () => {
    const expires = Date.now() + 30 * 86_400_000;
    const signature = await signMessageAsync({ message: sessionMessage(window.location.host, address!, expires) });
    const r = await fetch("/api/session", { method: "POST", body: JSON.stringify({ account: address, expires, signature }) });
    const { session, error } = await r.json();
    if (!session) throw new Error(error);
    keep(address!, { session });
    return session as string;
  };

  // every mutation below runs with the session that signed in
  const call = async (method: string, path: string, body?: object) => {
    await api(path, grant!.session, method, body);
    await server.refetch();
  };

  return {
    address, connector, mounted, status, grant, user, busy, error,
    signedIn: !!grant,
    loading: !!grant && server.isPending,
    loadError: server.error ? (server.error as Error).message : "",
    reload: () => void server.refetch(),
    // Base Account signs a Spend Permission; every other wallet approves USDC and sets an onchain weekly limit
    smart: connector?.type === "baseAccount",
    signOut: () => disconnect(),
    signIn: () => run("Waiting for your signature", async () => void (await sign())),

    authorize: (weekly: number, settings: Settings = user?.settings ?? DEFAULTS) =>
      run("Waiting for your wallet", async () => {
        if (!address || !connector || !BUYER) return;
        await switchChainAsync({ chainId: 8453 });
        const session = grant?.session ?? (await sign());
        const amount = BigInt(Math.round(weekly * 1e6));
        if (connector.type === "baseAccount") {
          // browser only: the server build of this package has no signing helpers
          const { requestSpendPermission } = await import("@base-org/account/spend-permission");
          const provider = (await connector.getProvider()) as Parameters<typeof requestSpendPermission>[0]["provider"];
          const sp = await requestSpendPermission({ provider, account: address, spender: BUYER, token: USDC, chainId: 8453, allowance: amount, periodInDays: 7 });
          const permission = sp.permission as Permission;
          await api("/api/user", session, "POST", { account: address, permission, signature: sp.signature, settings });
          keep(address, { session, permission });
        } else {
          // a year of weekly limits; the contract still releases only one week's worth in any week
          const year = amount * 52n;
          const approved = await client.readContract({ address: USDC, abi: erc20Abi, functionName: "allowance", args: [address, BUYER] });
          if (approved < year) {
            setBusy("Approve USDC in your wallet");
            await mined(await writeContractAsync({ address: USDC, abi: erc20Abi, functionName: "approve", args: [BUYER, year], chainId: 8453, dataSuffix: DATA_SUFFIX }));
          }
          setBusy("Set your weekly limit in your wallet");
          await mined(await writeContractAsync({ address: BUYER, abi: buyerAbi, functionName: "setWeeklyLimit", args: [amount], chainId: 8453, dataSuffix: DATA_SUFFIX }));
          await api("/api/user", session, "POST", { account: address, allowance: true, settings });
          keep(address, { session });
        }
      }),

    revoke: () =>
      run("Stopping the agent", async () => {
        if (!address || !grant) return;
        const p = grant.permission;
        if (BUYER && (p || connector?.type !== "baseAccount")) {
          await switchChainAsync({ chainId: 8453 });
          await mined(p
            ? await writeContractAsync({
                address: spendPermissionManagerAddress, abi: spendPermissionManagerAbi, functionName: "revoke",
                args: [{ ...p, allowance: BigInt(p.allowance), salt: BigInt(p.salt) }], dataSuffix: DATA_SUFFIX,
              })
            : await writeContractAsync({ address: BUYER, abi: buyerAbi, functionName: "revoke", dataSuffix: DATA_SUFFIX }));
        }
        await call("DELETE", "/api/user?account=" + address);
        keep(address, { session: grant.session });
      }),

    save: (settings: Settings) => run("Saving", () => call("POST", "/api/user", { account: address, settings })),
    join: () => run("Creating your address", () => call("POST", "/api/user", { account: address, join: true })),
    setPayee: (payee: string, merchant: string) => run("Saving", () => call("POST", "/api/user", { account: address, payee: { address: payee, merchant } })),
    payments: () => api<{ payments: Payment[] }>("/api/user?payments&account=" + address, grant!.session).then((d) => d.payments),

    connectInbox: (provider: Provider) =>
      run("Opening " + (provider === "gmail" ? "Google" : "Microsoft"), async () => {
        const { url } = await api<{ url: string }>("/api/inbox", grant!.session, "POST", { account: address, provider });
        window.location.assign(url);
        await new Promise(() => {}); // keep the button busy while the browser leaves
      }),
    syncInbox: () => run("Checking your inbox", () => call("POST", "/api/inbox/sync", { account: address })),
    disconnectInbox: (provider: Provider) => run("Disconnecting", () => call("DELETE", "/api/inbox?account=" + address + "&provider=" + provider)),

    photo: (file: File) =>
      run("Reading your receipt", async () => {
        const data = await api<{ status: string; merchant: string }>("/api/receipt", grant!.session, "POST", { account: address, image: await shrink(file) });
        if (data.status === "no-stock") throw new Error(data.merchant + " has no tokenized parent company, so nothing was bought.");
        if (data.status === "duplicate") throw new Error("That receipt has already counted.");
        await server.refetch();
      }),
  };
}

// phone photos are several MB; the model reads 1600px fine
async function shrink(file: File) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * k);
  canvas.height = Math.round(bmp.height * k);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.85);
}

const Context = createContext<ReturnType<typeof useAccountState> | null>(null);
export function AccountProvider({ children }: { children: ReactNode }) {
  return <Context.Provider value={useAccountState()}>{children}</Context.Provider>;
}
export const useR2S = () => useContext(Context)!;
