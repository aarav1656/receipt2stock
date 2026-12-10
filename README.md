# Receipt2Stock

Your receipt buys the company. Snap a receipt, paste an order email or upload a payment screenshot. A vision agent reads the merchant and the total, finds the publicly traded parent, and buys that company's Coinbase tokenized stock with a share of the receipt, in USDC on Base, straight into your own smart wallet.

A McDonald's receipt for 9.40 EUR becomes 0.0072 MCD in the buyer's wallet, with a card to share.

## How a receipt becomes stock

1. **Read.** A vision model returns merchant, total, currency, time and parent company. Non-USD totals convert at the day's rate.
2. **Prove the ticker.** The code accepts a ticker only when it is in the Coinbase Tokenized Stocks API and the company name matches the official one. A private merchant buys nothing.
3. **Check the market.** The order must fill on Base liquidity within 2% of price from a small order to a $500 one, and cost at most 3% more than an independent price: Chainlink NAV where Base has a feed, the listed share's last price otherwise.
4. **Buy.** The agent calls `ReceiptBuyer`, which pulls USDC under your Spend Permission and swaps through KyberSwap (Aerodrome Slipstream, FermiSwap and others) with your wallet as the recipient.
5. **Show.** Holdings read `balanceOfUI`. Each buy has a share card built only from its onchain `Bought` event.

## One signature, no popups, bounded by contract

You grant a weekly USDC allowance to `ReceiptBuyer` through Coinbase's SpendPermissionManager and sign in once. From then on a receipt is the only thing you send. The contract holds the agent to this:

| Rule | Enforced by |
|---|---|
| At most 5 USDC per buy | `MAX_USDC` |
| At most your weekly allowance, revocable any time | SpendPermissionManager |
| Only listed tokenized stocks | `listed` |
| Stock arrives in your wallet or the whole transaction reverts | balance check on your address |
| One buy per receipt | `used[account][receiptId]` |
| Only the agent can trigger | `NotAgent` |

## Evidence

All of it runs against real Base mainnet state: real B20 stock tokens, USDC, Coinbase Smart Wallet, SpendPermissionManager and live swap routes.

```
node scripts/e2e-anvil.mjs test/receipts/mcdonalds.jpg
US request: 451 not available in your country
balanceOfUI 722888n USDC 20000000n -> 17954421n
same receipt again: already
share card: I bought a Double Big Tasty meal and now own 0.0072 MCD
E2E PASS
```

- `contracts/test/ReceiptBuyer.fork.t.sol`: buys land in the user's wallet, redirected routes revert, short fills revert, receipts buy once, allowance and revocation hold.
- `npm run scan` quotes every token in the official list. On 2026-12-10 20:41 UTC, 210 of 498 filled a $500 order within 2% (`web/data/markets.json`).

## Run it

Needs Node 22+, Foundry 1.9+ (B20 precompiles) and an `AI_GATEWAY_API_KEY` or `OPENROUTER_API_KEY`.

```bash
git submodule update --init --recursive
cd web && npm install
node scripts/init-env.mjs                    # writes ../.env with a dedicated agent wallet
(cd ../contracts && forge test)
npm test
ANVIL_BIN=$(which anvil) node scripts/e2e-anvil.mjs test/receipts/mcdonalds.jpg
```

Base mainnet:

```bash
node --env-file=../.env scripts/deploy.mjs   # fund the agent wallet with a little ETH first
echo NEXT_PUBLIC_BUYER_ADDRESS=0x... >> ../.env
npm run build && ALLOW_UNKNOWN_COUNTRY=1 npm start
node --env-file=../.env scripts/live-buy.mjs test/receipts/mcdonalds.jpg
```

| Variable | Meaning |
|---|---|
| `AGENT_PRIVATE_KEY`, `SESSION_SECRET` | created by `init-env.mjs` |
| `NEXT_PUBLIC_BUYER_ADDRESS` | deployed `ReceiptBuyer` |
| `NEXT_PUBLIC_BUILDER_CODE` | Base Builder Code, appended to every transaction (ERC-8021) |
| `NEXT_PUBLIC_RPC_URL` | optional Base RPC |
| `LLM_MODEL` | vision model, comma separated fallbacks allowed |
| `ALLOW_UNKNOWN_COUNTRY` | set to 1 only for local runs, where no geolocation header exists |

## Who can use it

Receipt2Stock serves people outside the United States and its territories. Every page and API route checks the visitor's country and turns US requests away with HTTP 451. Tokenized stocks give economic exposure to shares, not voting or company rights.
