import { createPublicClient, fallback, http, parseAbi, type Address } from "viem";
import { base } from "viem/chains";
import { Attribution } from "ox/erc8021";

export const USDC: Address = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
export const BUYER = process.env.NEXT_PUBLIC_BUYER_ADDRESS as Address | undefined;

// ERC-8021 attribution, appended to every transaction this app sends (docs.base.org Builder Codes).
const code = process.env.NEXT_PUBLIC_BUILDER_CODE;
export const DATA_SUFFIX = code ? Attribution.toDataSuffix({ codes: [code] }) : undefined;

export const transport = process.env.NEXT_PUBLIC_RPC_URL
  ? http(process.env.NEXT_PUBLIC_RPC_URL)
  : fallback([http("https://mainnet.base.org"), http("https://base-rpc.publicnode.com"), http("https://base.drpc.org")]);

export const client = createPublicClient({ chain: base, transport });

export const stockAbi = parseAbi([
  "function balanceOfUI(address) view returns (uint256)",
  "function multiplier() view returns (uint256)",
  "function symbol() view returns (string)",
]);

export const buyerAbi = parseAbi([
  "struct SpendPermission { address account; address spender; address token; uint160 allowance; uint48 period; uint48 start; uint48 end; uint256 salt; bytes extraData; }",
  "function buy(SpendPermission permission, bytes signature, uint160 usdcAmount, address stock, uint256 minStockOut, bytes32 receiptId, string memo, bytes swapData) returns (uint256)",
  "function buyFromAllowance(address account, uint160 usdcAmount, address stock, uint256 minStockOut, bytes32 receiptId, string memo, bytes swapData) returns (uint256)",
  "function setWeeklyLimit(uint256 amount)",
  "function revoke()",
  "function weeklyLimit(address) view returns (uint256)",
  "function spendable(address) view returns (uint256)",
  "function listed(address) view returns (bool)",
  "function used(address,bytes32) view returns (bool)",
  "function setListed(address[] stocks, bool on)",
  "event Bought(address indexed account, address indexed stock, bytes32 indexed receiptId, uint256 usdcSpent, uint256 stockOut, string memo)",
  "error OverWeeklyLimit()",
  "error NotAgent()",
  "error BadPermission()",
  "error BadAmount()",
  "error NotListed()",
  "error ReceiptUsed()",
  "error TooLittleStock()",
]);

export const navAbi = parseAbi(["function latestRoundData() view returns (uint80,int256,uint256,uint256,uint80)"]);

// shares = raw token units x corporate-action multiplier (WAD)
export const toShares = (amount: bigint, multiplier: bigint, decimals = 8) =>
  Number((amount * multiplier) / 10n ** 18n) / 10 ** decimals;
