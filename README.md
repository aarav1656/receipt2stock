# Sliver

**Live app:** https://receipt2stock-production.up.railway.app

**You already pay Netflix, Uber and Amazon. Now you own a piece of them.**

Set it up once, and your receipt emails buy tokenized stock in the companies you pay: your Netflix receipt buys Netflix, your ride buys Uber, your iCloud bill buys Apple. Coinbase Tokenized Stocks, bought with USDC on Base, straight into your own wallet. Zero taps per purchase, in any country where the tokens are offered.

## The app

| Page | What it does |
|---|---|
| [`/`](https://receipt2stock-production.up.railway.app) | Pick what you pay and watch the receipt turn into shares, priced from Chainlink NAV on Base and the market scan |
| `/start` | Wallet, weekly limit, one tap inbox connect, then your year in companies as the receipts land |
| `/home` | What your wallet holds, this week's allowance, what is filling up toward the next buy |
| `/activity` | Every receipt with its proof and Basescan link, filtered by source and status |
| `/year` | What you paid each company in twelve months, with an image to share |
| `/subscriptions` | Repeating bills and the shares they add each month and year |
| [`/brands`](https://receipt2stock-production.up.railway.app/brands) | Every supported brand and the listed company it buys |
| `/settings` | Inboxes, forwarding address, wallet payments, limits, stop the agent |
| [`/privacy`](https://receipt2stock-production.up.railway.app/privacy) | What is read, what is stored, how to disconnect |

## Set up once

1. Connect any Base wallet. Base Account comes first, every installed browser wallet is listed by name (EIP-6963: MetaMask, Rabby, Rainbow and the rest), and phone wallets connect over WalletConnect.
2. Set a weekly USDC allowance. Base Account signs one Spend Permission. Any other wallet approves USDC and sets a weekly limit onchain, revocable in one transaction.
3. Press **Continue with Google**. Sliver asks to read your mail and nothing more (`gmail.readonly`), then opens only the receipts of the stores it knows.

The first scan reads your last 12 months and shows your year in companies: what you paid each one and how many times, from receipts the merchants signed. Those old receipts never spend anything. Every purchase after you connect buys.

From then on the purchase is the only thing you do. Each one moves across your feed, from verified to pending to bought:

```
Apple 3 CHF
Receipt verified -> $1.00 set aside -> Bought 0.0029 AAPL
DKIM verified, email.apple.com · basescan 0xdb214deb9d…
```

**Your subscriptions.** Netflix, iCloud+, YouTube Premium, Amazon Prime, Microsoft 365, Uber One and other repeating bills show up from your own verified receipts, with what each one adds to your holdings a month and a year.

## Three ways a purchase arrives

| Trigger | How |
|---|---|
| **Inbox connect** | One Google consent. The agent searches mail from the merchant sender list, reads each receipt raw and checks the merchant's signature. A connected inbox is checked every few minutes |
| **USDC payment** | Pay a merchant from your wallet (Base Pay, x402, a transfer). Pick the address from your own recent payments, name it once, and every later payment counts |
| **Forwarded receipt** | Any other mailbox forwards receipts to your private address with one rule, which the app writes for you |

A shop that sends no email gets a small photo upload.

## Proof, not trust

A receipt email buys only when the merchant itself signed it, however it arrived.

- **Straight from the mailbox.** An inbox receipt is the original message, byte for byte, so the merchant's own signature verifies with no forwarding step in between. Change one byte of the body and it buys nothing.
- **Read only.** The Google grant cannot send, change or delete mail. The app keeps merchant, total, currency, order number, date and plan name, and the refresh token is encrypted (AES-256-GCM). Disconnect revokes the grant at Google and deletes the token.
- **Your wallet, your inbox.** The sign in is signed and tied to the wallet and browser that started it, so a consent link cannot attach your mailbox to someone else's wallet.
- **DKIM.** The signature verifies against the merchant's published key, the signing domain is the merchant's own, and the From address belongs to the same merchant. Duplicated headers and body length limits are refused.
- **ARC.** When a signature stops verifying after forwarding, the seal of the receiving mailbox (Google or Microsoft) stands in: it covers the exact body and records that the merchant's DKIM passed.
- **Once per purchase.** Order confirmation, invoice and re-forward of one order share a key made from the merchant and the order number, then the signed Message-ID, then the signed content. A receipt that is both forwarded and read from the inbox buys once.
- **Refunds.** A refund or cancellation releases an allocation that has not bought yet. A bought one shows as refunded and the stock stays yours.
- **Purchases only.** Shipping, marketing and password mail buys nothing.

## Small amounts add up

Each purchase sets aside a flat amount (1 USDC by default) or a share of the total. Allocations collect per stock, and one swap buys when a stock reaches your threshold, or after a week. No dust trades.

## Which company you get

A curated ownership graph maps brands to their listed parent: Whole Foods, Audible, Twitch, Prime Video and AWS buy AMZN. YouTube and Google Play buy GOOGL. Instagram and WhatsApp buy META. LinkedIn, Xbox and GitHub buy MSFT. KFC, Pizza Hut and Taco Bell buy YUM. Uber Eats buys UBER. Every token in the graph is listed by Coinbase and has a USDC market on Base (`web/src/lib/merchants.mjs`).

## Bounded by contract

| Rule | Enforced by |
|---|---|
| At most 5 USDC per buy | `MAX_USDC` |
| At most your weekly allowance, revocable any time | SpendPermissionManager (Base Account), `weeklyLimit` and `revoke` (any other wallet) |
| Only listed tokenized stocks | `listed` |
| Stock arrives in your wallet or the whole transaction reverts | balance check on your address |
| One buy per batch of receipts | `used[account][receiptId]` |
| Only the agent can trigger | `NotAgent` |

Every buy is price checked: a stock buys only when a $500 order prices within 2% of a small one and the token costs at most 3% over the share it tracks (Chainlink NAV where Base has a feed).

## Evidence

Real merchant emails with their original signatures, sent over real SMTP to the hosted inbox, buying real B20 stock tokens on a fork of Base mainnet with a real Coinbase Smart Wallet. `--eoa` runs the same journey from a plain browser-style wallet that approves USDC and sets a weekly limit:

```
node scripts/e2e-anvil.mjs --smtp
US request: 451 not available in your country

[apple] sent over SMTP to ra4713c6a9592983dc3a0@eastiokaru.resend.app
[apple] {"merchant":"Apple","symbol":"AAPLc","proof":"DKIM verified, email.apple.com","total":3,"currency":"CHF","key":"0x75a034184a1e6587424914fe1b1413e9d675c20e8c4eaa732a8d92334906d145","source":"email","sent":1661474042000,"at":1796985367137,"status":"pending","units":"1000000"}

[recent payments] [{"address":"0x5a5A5a5a5A5a5a5a5a5A5a5A5A5a5a5A5A5A5A5A","count":1,"usdc":1}]
[wallet] paid the shop 3 USDC; balanceOfUI(AAPLc) 0n -> 584727n tx 0xdb214deb9de17f215b7c43814aeb924b7527bfa551e84b0c30fe4d6d5bcb57ea

[apple again] {"status":"duplicate","merchant":"Apple"}
[tampered total] {"status":"rejected","reason":"DKIM did not verify for apple.com"}
[forged From] {"status":"rejected","reason":"DKIM did not verify for netflix.com"}

[doordash] {"status":"pending","merchant":"DoorDash","symbol":"DASHc","proof":"DKIM verified, doordash.com","total":61.26,"currency":"USD","usdc":1}
[aws, ARC] {"status":"pending","merchant":"Amazon","symbol":"AMZNc","proof":"ARC verified by google.com, amazon.com","currency":"EUR","total":545.35,"usdc":1}
[DASHc] pending balanceOfUI 0n Waiting: no fair USDC market right now
[AMZNc] bought balanceOfUI 400346n 0x83bafb985c5cce594949669397db80ec02a701ddd35d83a4b27060382e523076

share card: My Apple spend bought me 0.0058 AAPL

activity feed:
  Apple (DKIM verified, email.apple.com) 3 CHF -> bought AAPLc 0.002924 0xdb214deb9de17f21…
  Apple (USDC payment 0x5f70f1d675170380d4ec9a76b7887cd1a7d4a8d707f119ce96cdd54bed7211ad) 3 USD -> bought AAPLc 0.002924 0xdb214deb9de17f21…
  Unverified mail (email)   -> skipped   DKIM did not verify for apple.com
  Unverified mail (email)   -> skipped   DKIM did not verify for netflix.com
  DoorDash (DKIM verified, doordash.com) 61.26 USD -> pending DASHc  Waiting: no fair USDC market right now
  Amazon (ARC verified by google.com, amazon.com) 545.35 EUR -> bought AMZNc 0.004003 0x83bafb985c5cce59…

E2E PASS
```

The same run ends with a second user who connects a mailbox. The Google endpoints are served locally with the real signed samples:

```
[inbox history] {"since":1765854720000,"totalUsd":61.26,"purchases":1,"merchants":[{"merchant":"DoorDash","symbol":"DASHc","count":1,"totalUsd":61.26,"lastAt":1765854720000}]}
[inbox live] {"merchant":"Apple","symbol":"AAPLc","proof":"DKIM verified, email.apple.com","total":3,"currency":"CHF","source":"inbox","status":"bought","units":"1000000","tx":"0x484659350539d192ef8809e790fa43a476a7478c55d2907b85f062523d2deb52","shares":0.00294571}
[inbox via Google] disconnected; 48 brands on /api/brands
E2E PASS
```

- `web/test/inbox.test.mjs`: the mailbox search names merchant senders only, a receipt from before the connect never allocates, a sign in belongs to one wallet and browser, the token is sealed.
- `web/test/mail.test.mjs`: Apple and DoorDash verify by DKIM, an AWS bill verifies through Google's ARC seal, a changed total or sender is refused.
- `web/test/subscriptions.test.mjs`: a plan counts when the receipt bills it, not when it is advertised in a footer.
- `contracts/test/ReceiptBuyer.fork.t.sol`: buys land in the user's wallet, redirected routes revert, short fills revert, receipts buy once, allowance and revocation hold on both authorization paths, and a pull above the weekly limit reverts.
- `npm run scan` quotes every token in the official list. On 2026-12-10 20:41 UTC, 210 of 498 filled a $500 order within 2% (`web/data/markets.json`).

## Deployed on Base Sepolia

Chain id 84532. The product contract is source verified on Sourcify. Coinbase tokenized stocks are not on Sepolia, so it runs against Sepolia test tokens with the same interfaces.

| Contract | Address | Explorer | Kind |
|---|---|---|---|
| ReceiptBuyer | 0x039f99dDf84AE51C18d320180ff45E0412A1A3Bf | [view](https://sepolia.basescan.org/address/0x039f99dDf84AE51C18d320180ff45E0412A1A3Bf) | product contract, Sourcify exact_match |
| Test USD (Sepolia), tUSD, 6 dec | 0x17905d0D652158970d262E5f9Bc1bB5f72Eb27Ec | [view](https://sepolia.basescan.org/address/0x17905d0D652158970d262E5f9Bc1bB5f72Eb27Ec) | test asset |
| Test NVDA share token (Sepolia), tNVDA | 0xb7d2cb5f8BA6E88111b4Df0C28b535ad8b161635 | [view](https://sepolia.basescan.org/address/0xb7d2cb5f8BA6E88111b4Df0C28b535ad8b161635) | test asset |
| Test TSLA share token (Sepolia), tTSLA | 0xdF14Ca42FBFb79b5bdd9E3E85BC4327A33BfFE20 | [view](https://sepolia.basescan.org/address/0xdF14Ca42FBFb79b5bdd9E3E85BC4327A33BfFE20) | test asset |
| TestSwapVenue (fixed price: 180 tUSD per tNVDA, 250 tUSD per tTSLA) | 0x85Ea62c5e5cCb7e5DD36c3AadCFE87E9178503c8 | [view](https://sepolia.basescan.org/address/0x85Ea62c5e5cCb7e5DD36c3AadCFE87E9178503c8) | test asset, plays the router |
| Coinbase SpendPermissionManager | 0xf85210B21cC50302F477BA56686d2019dC9b67Ad | [view](https://sepolia.basescan.org/address/0xf85210B21cC50302F477BA56686d2019dC9b67Ad) | real, same address as mainnet; the allowance path does not call it |

## Run it

Needs Node 22+ and Foundry 1.9+ (B20 precompiles).

```bash
git submodule update --init --recursive
cd web && npm install
node scripts/init-env.mjs                    # writes ../.env with a dedicated agent wallet
(cd ../contracts && forge test)
npm test
ANVIL_BIN=$(which anvil) node scripts/e2e-anvil.mjs        # Base Account path
ANVIL_BIN=$(which anvil) node scripts/e2e-anvil.mjs --eoa  # any other wallet
```

Base mainnet:

```bash
node --env-file=../.env scripts/deploy.mjs   # fund the agent wallet with a little ETH first
echo NEXT_PUBLIC_BUYER_ADDRESS=0x... >> ../.env
npm run build && ALLOW_UNKNOWN_COUNTRY=1 npm start
node --env-file=../.env scripts/live-buy.mjs my-receipt.eml
```

| Variable | Meaning |
|---|---|
| `AGENT_PRIVATE_KEY`, `SESSION_SECRET` | created by `init-env.mjs` |
| `NEXT_PUBLIC_BUYER_ADDRESS` | deployed `ReceiptBuyer` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google OAuth web client with `gmail.readonly` and redirect `<app>/api/inbox/callback` |
| `R2S_TOKEN_KEY` | 32 random bytes in hex, encrypts the Google refresh tokens |
| `R2S_INBOX_SYNC_MS` | how often connected inboxes are checked, default 180000 |
| `INBOUND_DOMAIN` | domain of the forwarding addresses |
| `RESEND_API_KEY` | pulls mail from a Resend inbox, which gives a free `*.resend.app` domain |
| `R2S_DATA_DIR` | where users and activity are stored, default `web/.data` |
| `NEXT_PUBLIC_BUILDER_CODE` | Base Builder Code, appended to every transaction (ERC-8021) |
| `NEXT_PUBLIC_RPC_URL` | optional Base RPC |
| `NEXT_PUBLIC_WC_PROJECT_ID` | Reown project id, adds phone wallets over WalletConnect |
| `R2S_LOOKBACK_BLOCKS` | how far back "recent payments" looks, default about a week |
| `AI_GATEWAY_API_KEY` or `OPENROUTER_API_KEY`, `LLM_MODEL` | vision model for receipt photos only; email needs no model |
| `ALLOW_UNKNOWN_COUNTRY` | set to 1 only for local runs, where no geolocation header exists |

Any mail server can deliver too: `POST /api/inbound?to=<address>` with the raw RFC 822 message as the body.

## Who can use it

Sliver serves people outside the United States and its territories. Setup, the app and its API check the visitor's country and turn US requests away with HTTP 451; the mail endpoint only acts for accounts that passed that check. Tokenized stocks give economic exposure to shares, not voting or company rights.
