import { createConfig } from "wagmi";
import { base } from "wagmi/chains";
import { baseAccount, walletConnect } from "wagmi/connectors";
import { transport } from "./chain";

const projectId = process.env.NEXT_PUBLIC_WC_PROJECT_ID;

// Installed browser wallets are not listed here: wagmi adds every one that announces itself (EIP-6963).
export const config = createConfig({
  chains: [base],
  connectors: [
    baseAccount({ appName: "Receipt2Stock", preference: { telemetry: false } }),
    ...(projectId
      ? [walletConnect({
          projectId,
          showQrModal: true,
          metadata: { name: "Receipt2Stock", description: "Own the companies you already pay", url: typeof window === "undefined" ? "https://receipt2stock-production.up.railway.app" : window.location.origin, icons: [] },
        })]
      : []),
  ],
  transports: { [base.id]: transport },
  ssr: true,
});
