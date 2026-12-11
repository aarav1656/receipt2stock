# Receipt2Stock

**Live app:** https://receipts.darkbook.io

**Contact:** hello@darkbook.io

Every purchase becomes ownership. Set it up once, and your receipt emails buy tokenized stock in the companies you pay: your Netflix receipt buys Netflix, your ride buys Uber, your iCloud bill buys Apple. Coinbase Tokenized Stocks, bought in USDC on Base, straight into your own smart wallet. Zero taps per purchase, in any country where the tokens are offered.

## Set up once

1. Connect a Base Account.
2. Sign a weekly USDC allowance (Base Account Spend Permissions).
3. Copy your private forwarding address.
4. Add one Gmail filter, or an Outlook redirect rule, for the merchants you pick.

From then on the purchase is the only thing you do. The app shows each one as it lands:

```
Apple (DKIM verified, email.apple.com) 3 CHF -> bought AAPL, tx 0x7df371f79bae6791…
```

## Three ways a purchase arrives

| Trigger | How |
|---|---|
| **Receipt email** | Forwarded by your mailbox to your address, verified by the merchant's own signature |
| **USDC payment** | Pay a merchant from your wallet (Base Pay, x402, a transfer). Name the address once and every later payment counts |
| **Receipt photo** | For a shop that sends no email |

## Proof, not trust

A receipt email buys only when the merchant itself signed it.

- **DKIM.** The signature verifies against the merchant's published key, the signing domain is the merchant's own, and the From address belongs to the same merchant. Duplicated headers and body length limits are refused.
- **ARC.** When a signature stops verifying after forwarding, the seal of the receiving mailbox (Google or Microsoft) stands in: it covers the exact body and records that the merchant's DKIM passed.
- **Once per purchase.** Order confirmation, invoice and re-forward of one order share a key made from the merchant and the order number, then the signed Message-ID, then the signed content.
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
| At most your weekly allowance, revocable any time | SpendPermissionManager |
| Only listed tokenized stocks | `listed` |
| Stock arrives in your wallet or the whole transaction reverts | balance check on your address |
| One buy per batch of receipts | `used[account][receiptId]` |
| Only the agent can trigger | `NotAgent` |

The agent also refuses to overpay: a stock buys only when a $500 order prices within 2% of a small one and the token costs at most 3% over the share it tracks (Chainlink NAV where Base has a feed).

## Evidence

Real merchant emails with their original signatures, sent over real SMTP to the hosted inbox, buying real B20 stock tokens on a fork of Base mainnet with a real Coinbase Smart Wallet:

```
node scripts/e2e-anvil.mjs --smtp
US request: 451 not available in your country

[apple] sent over SMTP to r77f0da09ffb9190b78b1@eastiokaru.resend.app
[apple] {"merchant":"Apple","symbol":"AAPLc","proof":"DKIM verified, email.apple.com","total":3,"currency":"CHF","key":"0x75a034184a1e6587424914fe1b1413e9d675c20e8c4eaa732a8d92334906d145","source":"email","at":1796977488616,"status":"pending","units":"1000000"}
[wallet] paid the shop 3 USDC; balanceOfUI(AAPLc) 0n -> 587199n tx 0x7df371f79bae6791015ad8116d9fad6fe853ea2fe173987a16abac75c9749349

[apple again] {"status":"duplicate","merchant":"Apple"}
[tampered total] {"status":"rejected","reason":"DKIM did not verify for apple.com"}
[forged From] {"status":"rejected","reason":"DKIM did not verify for netflix.com"}

[doordash] {"status":"pending","merchant":"DoorDash","symbol":"DASHc","proof":"DKIM verified, doordash.com","total":61.26,"currency":"USD","usdc":1}
[aws, ARC] {"status":"pending","merchant":"Amazon","symbol":"AMZNc","proof":"ARC verified by google.com, amazon.com","currency":"EUR","total":545.35,"usdc":1}
[DASHc] pending balanceOfUI 0n Waiting: no fair USDC market right now
[AMZNc] bought balanceOfUI 403636n 0x7700490bb4230a468ab0bdbb0108842e173b69a40924b6a055c0ae6b7314bea6

share card: My Apple spend bought me 0.0059 AAPL

activity feed:
  Apple (DKIM verified, email.apple.com) 3 CHF -> bought AAPLc 0.002936 0x7df371f79bae6791…
  Apple (USDC payment 0x8ed8f6f38dd7dc0d61a543d29284f3589c1734e0851a681d4700e4ae91a70b1b) 3 USD -> bought AAPLc 0.002936 0x7df371f79bae6791…
  Unverified mail (email)   -> skipped   DKIM did not verify for apple.com
  Unverified mail (email)   -> skipped   DKIM did not verify for netflix.com
  DoorDash (DKIM verified, doordash.com) 61.26 USD -> pending DASHc  Waiting: no fair USDC market right now
  Amazon (ARC verified by google.com, amazon.com) 545.35 EUR -> bought AMZNc 0.004036 0x7700490bb4230a46…

E2E PASS
```

- `web/test/mail.test.mjs`: Apple and DoorDash verify by DKIM, an AWS bill verifies through Google's ARC seal, a changed total or sender is refused.
- `contracts/test/ReceiptBuyer.fork.t.sol`: buys land in the user's wallet, redirected routes revert, short fills revert, receipts buy once, allowance and revocation hold.
- `npm run scan` quotes every token in the official list. On 2026-12-10 20:41 UTC, 210 of 498 filled a $500 order within 2% (`web/data/markets.json`).

## Run it

Needs Node 22+ and Foundry 1.9+ (B20 precompiles).

```bash
git submodule update --init --recursive
cd web && npm install
node scripts/init-env.mjs                    # writes ../.env with a dedicated agent wallet
(cd ../contracts && forge test)
npm test
ANVIL_BIN=$(which anvil) node scripts/e2e-anvil.mjs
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
| `INBOUND_DOMAIN` | domain of the forwarding addresses |
| `RESEND_API_KEY` | pulls mail from a Resend inbox, which gives a free `*.resend.app` domain |
| `HOSTINGER_MAIL_TOKEN`, `HOSTINGER_MAIL_BOX` | pulls mail from a Hostinger mailbox; a catch-all on `INBOUND_DOMAIN` delivers into it (the live app uses `darkbook.io`) |
| `HOSTINGER_MAIL_WEBHOOK_SECRET` | lets the mailbox webhook at `/api/inbound/hostinger` start a pull the moment mail lands |
| `EDGE_SECRET` | shared with `edge/`, the Vercel edge that serves `receipts.darkbook.io` and passes the visitor's country |
| `R2S_DATA_DIR` | where users and activity are stored, default `web/.data` |
| `NEXT_PUBLIC_BUILDER_CODE` | Base Builder Code, appended to every transaction (ERC-8021) |
| `NEXT_PUBLIC_RPC_URL` | optional Base RPC |
| `AI_GATEWAY_API_KEY` or `OPENROUTER_API_KEY`, `LLM_MODEL` | vision model for receipt photos only; email needs no model |
| `ALLOW_UNKNOWN_COUNTRY` | set to 1 only for local runs, where no geolocation header exists |

Any mail server can deliver too: `POST /api/inbound?to=<address>` with the raw RFC 822 message as the body.

## Who can use it

Receipt2Stock serves people outside the United States and its territories. The site and its API check the visitor's country and turn US requests away with HTTP 451; the mail endpoint only acts for accounts that passed that check. Tokenized stocks give economic exposure to shares, not voting or company rights.
