import { parseAbi, type Address } from "viem";

// Coinbase SpendPermissionManager on Base
export const spendPermissionManagerAddress: Address = "0xf85210B21cC50302F477BA56686d2019dC9b67Ad";
export const spendPermissionManagerAbi = parseAbi([
  "struct SpendPermission { address account; address spender; address token; uint160 allowance; uint48 period; uint48 start; uint48 end; uint256 salt; bytes extraData; }",
  "function revoke(SpendPermission spendPermission)",
]);
