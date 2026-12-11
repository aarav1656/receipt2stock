# Receipt2Stock design

Art direction: a bright, exact money app. Heavy wide grotesk and large tabular figures; one cobalt stamp ink; the printed receipt is the only prop.

## Tokens
| token | value | job |
|---|---|---|
| --ground | #f4f5f8 | page ground |
| --panel | #ffffff | cards, sheets |
| --line | #e2e4ec | separators, panel edges |
| --ink | #0e1221 | text, primary buttons on cobalt fields |
| --ink-2 | #454b61 | secondary text |
| --ink-3 | #656b82 | notes (AA on ground) |
| --accent | #1f3ae0 | actions, focus, active nav, stamp, brand fields |
| --accent-soft | #e8ebfc | selected chips, progress track |
| --ok / --ok-soft | #0b6e45 / #e3f4ec | bought, live |
| --warn / --warn-soft | #7d5200 / #fff1d1 | waiting |
| --bad / --bad-soft | #a8231b / #fdeae8 | failed, destructive |

Type: Mona Sans only (next/font, wght 400-800, wdth 100-118). Display weight 750, wdth 112, tracking -0.03em. UI 400/550/650, wdth 100. Tabular figures on every amount.
Scale px: 12 / 14 / 16 / 20 / 28 / 40 / 56 / 88.
Spacing: 4 8 12 16 24 32 48 64 96 144.
Radius: panels 20, controls and rows 12, buttons and chips 999.
Elevation: none at rest. Tone step between ground and panel, 1px --line edge.
Motion: receipt prints once on the landing, stamp lands once; year reveal rows rise and totals count up. Transform and opacity only, off under prefers-reduced-motion. Press scale 0.97.
Refusals: serif display, monospace labels, uppercase tracked eyebrows, gradients, glows, icon feature cards, numbered 01 steps, green brand accent, paper wallpaper.
Structure taken from: Public stock rows, Rocket Money recurring list, Mercury sidebar and balance, Acorns calculator.
