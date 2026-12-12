#!/usr/bin/env bash
# Deploys the test assets and ReceiptBuyer to Base Sepolia, then runs the buy flow as real transactions.
# REHEARSE=http://127.0.0.1:8564 runs the same sequence on an anvil fork of Base Sepolia and writes nothing.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$HOME/.local/foundry-1.10.1:$PATH" FOUNDRY_DISABLE_NIGHTLY_WARNING=1
RPC="${REHEARSE:-https://sepolia.base.org}"
EXPLORER=https://sepolia.basescan.org
OUT=.progress/sepolia-run${REHEARSE:+-rehearsal}
mkdir -p .progress; : > "$OUT.tsv"
set -a; . ./.env; set +a
DEPLOYER=$(cast wallet address --private-key "$AGENT_PRIVATE_KEY")
if [ -z "${SEPOLIA_USER_KEY:-}" ]; then
  SEPOLIA_USER_KEY=$(cast wallet new --json | jq -r '.data[0].private_key')
  printf '\nSEPOLIA_USER_KEY=%s\n' "$SEPOLIA_USER_KEY" >> .env; chmod 600 .env
fi
USER_ADDR=$(cast wallet address --private-key "$SEPOLIA_USER_KEY")
echo "deployer $DEPLOYER user $USER_ADDR rpc $RPC"
if [ -n "${REHEARSE:-}" ]; then
  cast rpc anvil_setBalance "$DEPLOYER" 0x16345785D8A0000 --rpc-url "$RPC" >/dev/null
fi
[ "$(cast balance "$DEPLOYER" --rpc-url "$RPC")" != 0 ] || { echo "deployer has no Sepolia ETH"; exit 1; }

(cd contracts && forge script script/DeploySepolia.s.sol --rpc-url "$RPC" --private-key "$AGENT_PRIVATE_KEY" --broadcast 2>&1 | tee "../$OUT-deploy.log" | grep -E '^\s+(TEST_|RECEIPT_)|Error|error' || true)
addr() { grep -E "^\s*$1=" "$OUT-deploy.log" | head -1 | cut -d= -f2 | tr -d ' '; }
USD=$(addr TEST_USD); NVDA=$(addr TEST_NVDA); TSLA=$(addr TEST_TSLA); VENUE=$(addr TEST_VENUE); BUYER=$(addr RECEIPT_BUYER)
for a in "$USD" "$NVDA" "$TSLA" "$VENUE" "$BUYER"; do
  [[ "$a" =~ ^0x[0-9a-fA-F]{40}$ ]] || { echo "address missing, see $OUT-deploy.log"; exit 1; }
  [ "$(cast code "$a" --rpc-url "$RPC")" != 0x ] || { echo "no code at $a"; exit 1; }
done
printf 'TEST_USD=%s\nTEST_NVDA=%s\nTEST_TSLA=%s\nTEST_VENUE=%s\nRECEIPT_BUYER=%s\nDEPLOYER=%s\nUSER=%s\n' "$USD" "$NVDA" "$TSLA" "$VENUE" "$BUYER" "$DEPLOYER" "$USER_ADDR" > "$OUT-addresses.env"

step() { # step <label> <key> <to> <sig> [args...]
  local label=$1 key=$2; shift 2
  local j; j=$(cast send --json --rpc-url "$RPC" --private-key "$key" "$@")
  [ "$(jq -r .status <<<"$j")" = 0x1 ] || { echo "FAILED: $label: $j"; exit 1; }
  printf '%s\t%s\t%s\n' "$label" "$(jq -r .transactionHash <<<"$j")" "$(cast to-dec "$(jq -r .blockNumber <<<"$j")")" | tee -a "$OUT.tsv"
}
expect_revert() { # expect_revert <label> <expected error name> <cast call args...>
  local label=$1 want=$2; shift 2
  local sel; sel=$(cast sig "$want()")
  local o; o=$(cast call --rpc-url "$RPC" --from "${CALLER:-$DEPLOYER}" "$@" 2>&1 || true)
  grep -q "$sel\|$want" <<<"$o" || { echo "GUARD DID NOT HOLD: $label: $o"; exit 1; }
  printf 'GUARD\t%s\treverts %s (%s)\n' "$label" "$want" "$sel" | tee -a "$OUT.tsv"
}

if [ "$(cast balance "$USER_ADDR" --rpc-url "$RPC")" = 0 ]; then
  step "fund user wallet with gas" "$AGENT_PRIVATE_KEY" "$USER_ADDR" --value 0.00004ether
fi
step "mint 20 tUSD to user" "$AGENT_PRIVATE_KEY" "$USD" "mint(address,uint256)" "$USER_ADDR" 20000000
step "user approves buyer for 20 tUSD" "$SEPOLIA_USER_KEY" "$USD" "approve(address,uint256)" "$BUYER" 20000000
step "user sets weekly limit 8 tUSD" "$SEPOLIA_USER_KEY" "$BUYER" "setWeeklyLimit(uint256)" 8000000
R1=$(cast keccak "receipt-sepolia-1"); R2=$(cast keccak "receipt-sepolia-2"); R3=$(cast keccak "receipt-sepolia-3")
BUY="buyFromAllowance(address,uint160,address,uint256,bytes32,string,bytes)"
swapdata() { cast calldata "swap(address,uint256,address)" "$1" "$2" "$USER_ADDR"; }
step "agent buys 4 tUSD of tNVDA for receipt 1" "$AGENT_PRIVATE_KEY" "$BUYER" "$BUY" "$USER_ADDR" 4000000 "$NVDA" 1 "$R1" "Netflix receipt 1" "$(swapdata "$NVDA" 4000000)"
step "agent buys 3 tUSD of tTSLA for receipt 2" "$AGENT_PRIVATE_KEY" "$BUYER" "$BUY" "$USER_ADDR" 3000000 "$TSLA" 1 "$R2" "Uber receipt 2" "$(swapdata "$TSLA" 3000000)"

expect_revert "same receipt id again" ReceiptUsed "$BUYER" "$BUY" "$USER_ADDR" 1000000 "$NVDA" 1 "$R1" "replay" "$(swapdata "$NVDA" 1000000)"
expect_revert "2 tUSD more, 9 of 8 tUSD weekly limit" OverWeeklyLimit "$BUYER" "$BUY" "$USER_ADDR" 2000000 "$NVDA" 1 "$R3" "over limit" "$(swapdata "$NVDA" 2000000)"
CALLER=$USER_ADDR expect_revert "buy by a wallet that is not the agent" NotAgent "$BUYER" "$BUY" "$USER_ADDR" 1000000 "$NVDA" 1 "$R3" "x" "$(swapdata "$NVDA" 1000000)"

echo "--- read back"
{
  echo "user tNVDA  $(cast call "$NVDA" 'balanceOf(address)(uint256)' "$USER_ADDR" --rpc-url "$RPC")"
  echo "user tTSLA  $(cast call "$TSLA" 'balanceOf(address)(uint256)' "$USER_ADDR" --rpc-url "$RPC")"
  echo "user tUSD   $(cast call "$USD" 'balanceOf(address)(uint256)' "$USER_ADDR" --rpc-url "$RPC")"
  echo "buyer tUSD  $(cast call "$USD" 'balanceOf(address)(uint256)' "$BUYER" --rpc-url "$RPC")"
  echo "used[user][receipt1] $(cast call "$BUYER" 'used(address,bytes32)(bool)' "$USER_ADDR" "$R1" --rpc-url "$RPC")"
  echo "used[user][receipt2] $(cast call "$BUYER" 'used(address,bytes32)(bool)' "$USER_ADDR" "$R2" --rpc-url "$RPC")"
  echo "used[user][receipt3] $(cast call "$BUYER" 'used(address,bytes32)(bool)' "$USER_ADDR" "$R3" --rpc-url "$RPC")"
  echo "spendable(user) $(cast call "$BUYER" 'spendable(address)(uint256)' "$USER_ADDR" --rpc-url "$RPC")"
  echo "listed(tNVDA) $(cast call "$BUYER" 'listed(address)(bool)' "$NVDA" --rpc-url "$RPC")"
} | tee "$OUT-readback.txt"
echo "explorer: $EXPLORER/address/$BUYER"
