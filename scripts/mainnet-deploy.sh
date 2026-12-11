#!/usr/bin/env bash
# Deploys to Base mainnet, writes NEXT_PUBLIC_BUYER_ADDRESS into .env and the host, then redeploys the app.
# REHEARSE=http://127.0.0.1:8545 runs the deploy on a fork and writes nothing.
set -euo pipefail
cd "$(dirname "$0")/.."
get() { grep -E "^$1=" .env | head -1 | cut -d= -f2- || true; }
[ -n "${REHEARSE:-}" ] || [ -z "$(get NEXT_PUBLIC_BUYER_ADDRESS)" ] || { echo "NEXT_PUBLIC_BUYER_ADDRESS is already set in .env: nothing to do"; exit 1; }
RPC="${REHEARSE:-https://mainnet.base.org}"
LOG=$(mktemp)
(cd contracts && forge build)
(cd web && NEXT_PUBLIC_RPC_URL="$RPC" node --env-file=../.env scripts/deploy.mjs) | tee "$LOG"
ADDRESS=$(grep -E '^NEXT_PUBLIC_BUYER_ADDRESS=' "$LOG" | cut -d= -f2)
[[ "$ADDRESS" =~ ^0x[0-9a-fA-F]{40}$ ]] || { echo "no address found, see $LOG"; exit 1; }
[ "$(cast code "$ADDRESS" --rpc-url "$RPC")" != "0x" ] || { echo "no code at $ADDRESS"; exit 1; }
echo "NEXT_PUBLIC_BUYER_ADDRESS=$ADDRESS"
[ -z "${REHEARSE:-}" ] || { echo "rehearsal: .env and host left unchanged"; exit 0; }
if grep -q "^NEXT_PUBLIC_BUYER_ADDRESS=" .env; then sed -i '' "s/^NEXT_PUBLIC_BUYER_ADDRESS=.*/NEXT_PUBLIC_BUYER_ADDRESS=$ADDRESS/" .env; else printf '\nNEXT_PUBLIC_BUYER_ADDRESS=%s\n' "$ADDRESS" >> .env; fi
cd web
printf %s "$ADDRESS" | railway variable set NEXT_PUBLIC_BUYER_ADDRESS --stdin -p 1597ed9e-c804-4e85-9b8c-cfe2491e7077 -e production -s receipt2stock --skip-deploys
railway up -p 1597ed9e-c804-4e85-9b8c-cfe2491e7077 -e production -s receipt2stock --ci
