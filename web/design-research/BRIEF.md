# App screen brief (category convention: consumer investing)

1. Reference family: Public.com (stock rows), Rocket Money (subscriptions), Mercury demo (chrome and balance), Robinhood (summary rows). Acorns for invest-as-you-spend tone.
2. Not like the siblings: no cream paper and serif (Coattails), no green and gold (Holder Club), no dark navy and gold (ShareRoute). Cool white, cobalt, Albert Sans.
3. Tokens: see ../DESIGN.md.
4. Chrome: 232px left sidebar at >=960px (wordmark, Home, Activity, Year, Subscriptions, Settings, Base chip, wallet button); at <960px a 56px top bar (wordmark, wallet) and a fixed 5-item bottom tab bar with icons and 11px labels. /start hides the nav and shows step progress.
5. Routes, reading order:
- /start: progress (3 segments), one screen per step: wallet + sign in; weekly limit; connect inbox (Google, Microsoft, 'Other mailbox' disclosure). After connect: scanning state, then the year reveal.
- /home: total owned (large, cents smaller) and share count; weekly allowance meter; holdings rows (logo, company, ticker, shares, value); 'filling up' rows with progress to threshold; latest five activity rows.
- /activity: filter chips by source and status; receipt rows with a torn-edge slip motif: logo, merchant, amount, three-stop track verified, set aside, bought; DKIM domain; Basescan and share card links.
- /year: total paid, purchase count, per merchant rows with ticker, count, total, share of year; share card.
- /subscriptions: header total per month and year in stock; rows: logo, plan, ticker, per month, per year, shares per year.
- /settings: sources (inboxes with state, last sync, sync now, disconnect; forwarding address; wallet payees; photo upload), amounts per purchase, weekly limit, stop the agent.
6. Mobile: single column, rows keep logo + two lines + right value; sidebar becomes tab bar; no horizontal scroll.
7. Keep: wallet picker, spend permission and approve+limit flows, ERC-8021 suffix, session signature, payees, photo upload, share card /c/[tx], geofence.
8. Done: tests and build green; screenshots of every route at 390 and 1440 opened and fixed.

Signature element: the printed receipt that turns into ownership. Once on the landing (receipt prints, OWNED stamp in cobalt ink), and as the left torn edge of activity rows.
