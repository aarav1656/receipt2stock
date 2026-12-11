# 90 second Loom

One real loop: set the filter once, a real receipt arrives, the bucket fills, the stock lands in the wallet on Base. Record during the US session (14:30 to 21:00 UTC) so every market is quoting.

Prepare:
- ReceiptBuyer deployed (`./scripts/mainnet-deploy.sh`), the live app at https://receipt2stock-production.up.railway.app.
- Base Account holding 5 USDC, outside the US.
- Settings: flat $0.60, buy at $1.00.
- Two receipt emails from one company, under 14 days old (Uber, Apple or Amazon), not yet forwarded.
- Gmail open on Forwarding and Filters, Basescan open.

| Time | Screen | Say |
|---|---|---|
| 0:00-0:10 | First screen: "You already pay Netflix, Uber and Amazon" | "I pay these companies every month and own none of them." |
| 0:10-0:35 | Sign in, allowance, copy address, paste the From list into a Gmail filter, tick Forward | "I do this once. One allowance, one filter. Nothing else, ever." |
| 0:35-0:50 | First receipt arrives, feed shows verified then pending, bucket half full | "Apple signed that email, so it counts. Sixty cents set aside." |
| 0:50-1:10 | Second receipt arrives, bucket fills, feed shows Bought | "The bucket is full. It checks the price against the real share and buys. I did nothing." |
| 1:10-1:20 | Basescan transaction, then the wallet shelf | "Real tokenized stock, in my own wallet, on Base." |
| 1:20-1:30 | Subscriptions view and share card | "Every bill I already pay now builds a stake." |
