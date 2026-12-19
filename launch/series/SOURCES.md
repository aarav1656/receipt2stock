# Sources for every number in the Sliver X series

Live pages are https://receipt2stock-production.up.railway.app. All reads are dated 2026-12-19.

| Where | Number | Source |
|---|---|---|
| ep01, banner | 48 brands, 35 listed companies, Amazon group of six brands | /brands page text |
| ep01, banner | AMZN $265.85 | /brands card as captured |
| ep01 | other company prices visible on the brand wall | /brands page as captured |
| ep02 | block 72,319,497; Alphabet $284.07, Meta $711.76, Microsoft $453.41, Apple $337.96, Amazon $265.85; $5, 210 stocks, 0 taps, 3% | landing Proof section as captured (capture x-proof2) |
| ep02, ep06 | block 72,317,858, market scan of 10 Dec 2026 | landing calculator footnote as captured (capture c6-calc). A re-read the same day showed block 72,366,172 |
| ep03 | $5 per buy, 3% over the share | landing Proof table, re-read today |
| ep04 | 3 tUSD, 0.012 tTSLA, block 70906090, Dec 12 2026 07:18:06 PM UTC | eth_getTransactionReceipt on https://sepolia.base.org for 0xb17e0150...e88d2 (status 1); timestamp from the explorer page |
| ep04 | 0.02222222 tNVDA, 0.012 tTSLA, 13 tUSD, 3 tokens, $0.00 explorer value | eth_call balanceOf for 0x729966743e40ee5b1ef39529c252288172629635 (about block 73708733); token count and USD value from the explorer page |
| ep04 | 3 wallet transactions, blocks 70906038, 70906054, 70906062 | explorer wallet page as captured (capture c4-wallet) |
| ep05 | Exact Match, 2026-12-12 | sourcify.dev/server/v2/contract/84532/0x039f99dDf84AE51C18d320180ff45E0412A1A3Bf |
| ep05 | 10 files, 793 lines (178 own), solc 0.8.26, 200 runs, 5,255 and 5,838 bytes, deploy block 70,906,016 | repo.sourcify.dev page as captured (capture c5-src) |
| ep06 | $5, 0.5337 sh, SBUX $112.41, $60.00; earlier state $2, $72.00, NFLX $60.00, UBER $60.75, AMZN $265.85 | landing calculator as captured (capture c6-calc) |
| ep07 | AES-256-GCM, read-only scope, no stored bodies, disconnect | /privacy page text, re-read today |

Base Sepolia figures are test tokens, not real stocks or money.
