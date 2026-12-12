# Sources for every figure and frame in the Sliver launch film

Captured 2026-12-12 21:16 to 21:18 UTC.

| On screen | Source |
|---|---|
| Hook card: Netflix slip "0 shares of NFLX owned" | Typeset card, no market figure. The statement is the film's premise; no number on it comes from a data source |
| Landing calculator, brand chips, OWNED stamp, $72.00 "Yours after a year" | Live landing page, refshot 1440x900 (launch/cap/live-landing.png). Calculator prices "Chainlink NAV at block 69,599,171" are printed on the page itself |
| Connect your inbox, "Continue with Google", read-only bullets | App /start inbox step, .progress/shots/v2/start-inbox-1440.png, cropped below the header (copy matches web/src/components/app/start.tsx line 136 and the bullets in the same file) |
| "A receipt buys only when the merchant itself signed it" and the rule table | Live landing, "Proof, not trust" section (launch/cap/t-proof.png, cut from launch/cap/live-landing-full.png) |
| Weekly limit $5 / $10 / $25 / $50, "The contract refuses anything past it" | Live landing, "Set it once. Every bill buys." section (launch/cap/t-limit.png) |
| Explorer row: buyFromAllowance, Success, block 70906072, 4 tUSD in, 0.022222222222222222 tNVDA minted to 0x72...9635, "This is a testnet transaction only" | https://base-sepolia.blockscout.com/tx/0x70f7b18b47980f90cd66acae025bd7df2d2c6a225ad6655a8d9474d14a79e0aa read 2026-12-12 21:17 UTC (launch/cap/blockscout-tx.png). Same tx and figures in .progress/SEPOLIA.md. Test tokens tUSD and tNVDA, not Coinbase tokens, not real money |
| Basescan | sepolia.basescan.org answers headless captures with a Cloudflare challenge, so the film shows the Base Sepolia Blockscout page for the same transaction hash |
| Film build | The Remotion render (launch/brief.yaml) failed twice on a Chrome launch timeout under machine load (load average above 200), so the delivered film.mp4 is assembled with ffmpeg from the same captures and captions |
