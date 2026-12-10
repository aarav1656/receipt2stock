import { createConfig } from "wagmi";
import { base } from "wagmi/chains";
import { baseAccount } from "wagmi/connectors";
import { transport } from "./chain";

export const config = createConfig({
  chains: [base],
  connectors: [baseAccount({ appName: "Receipt2Stock" })],
  transports: { [base.id]: transport },
  ssr: true,
});
