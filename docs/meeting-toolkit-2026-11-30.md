# Meeting toolkit: what changed on 30 November 2026

TickerLantern was a long research site. It is now a tool for the meeting itself: the advisor taps the question the client just asked and gets one clear chart, in English or Traditional Chinese, that can be explained in a minute. The research is still here, behind the meeting pages.

The test the design was built to pass: a client says "Markets just dropped. Should I sell?" From the home page that is one tap to a history chart with a plain takeaway, a second tap to show it full screen, in either language, and a one-page recap can be printed at the end.

## What a visitor finds

| Address | Purpose |
|---|---|
| `/` | "What did your client just ask?" All 26 questions, a word filter and four life-stage chips. |
| `/conversations/` | The same questions grouped into six chapters. |
| `/conversations/<card>` | One card: the question as the heading, one chart, at most three controls in view (more under "More settings"), Reset, a takeaway that rewrites itself, "See the numbers", assumptions, dated sources, further reading in the Library. |
| `/plan` | The calculation cards as a planning hub. |
| `/markets` | A calm valuation chart for clients. `/valuations` is the Pro view (the existing index workbench). |
| `/meeting` | Agenda builder: line up cards, reorder, copy a link, or start from one of seven playlists. Saved in the browser only. |
| `/present` | Full-screen Present mode: arrows, space or swipe; B blanks the screen; S is a spotlight; F is full screen. No header, no notes. |
| `/recap` | One US Letter page for up to six cards: small chart, takeaway, numbers used, a question to think about, sources, and a QR code that reopens the same cards with the same numbers. |
| `/glossary` | 83 terms: English, Traditional Chinese, a plain meaning in both, and a line to say aloud in Cantonese. |
| `/sources-and-method` | Every figure with its source, link and the date it was read; tax tables; data series; how the cards are built; what could not be confirmed. |
| `/research/` | The Library (364 guides, 1,522 charts) with filters for topic, life stage and account. |
| `/analysis` | Research desk: bank analysis, structured notes, market-linked GICs. Linked from the footer, never from a card or Present mode. |
| `/design-system` | Tokens and parts, and the two visual directions that were considered. |

Each page exists under `/zh/` in Traditional Chinese at the same address as before.

### The 26 cards

| Chapter | Question | 中文 | Address |
|---|---|---|---|
| Why invest | “Why not just keep it in savings?” | 「把錢放在儲蓄戶口不就好了嗎？」 | `/conversations/keep-it-in-savings` |
| | “Can’t I start in a few years?” | 「遲幾年才開始可以嗎？」 | `/conversations/cost-of-waiting` |
| | “What can a small monthly amount really do?” | 「每月供少少錢，真的有用嗎？」 | `/conversations/monthly-plan` |
| | “Should I invest it all now or ease in?” | 「應該一次過投資，還是分段入市？」 | `/conversations/all-at-once-or-ease-in` |
| Risk and feelings | “Markets just dropped. Should I sell?” | 「市場剛剛大跌，我應該賣出嗎？」 | `/conversations/markets-dropped` |
| | “Shouldn’t I wait until things settle down?” | 「是不是等市況穩定一點再入市比較好？」 | `/conversations/wait-until-it-settles` |
| | “How long do I need to stay invested?” | 「我需要持有多久？」 | `/conversations/how-long-to-stay` |
| | “What does a balanced portfolio feel like year to year?” | 「均衡組合每年的起伏是怎樣的？」 | `/conversations/balanced-ride` |
| | “How much risk is right for me?” | 「我適合承受多少風險？」 | `/conversations/how-much-risk` |
| Building the portfolio | “Why not just buy the best few stocks?” | 「為甚麼不只買最好的幾隻股票？」 | `/conversations/why-diversify` |
| | “Isn’t one kind of investment enough?” | 「只買一類投資不夠嗎？」 | `/conversations/asset-classes` |
| | “Is a balanced portfolio the safe middle?” | 「均衡組合是不是最穩陣的中間選擇？」 | `/conversations/balanced-middle` |
| | “Why sell what’s doing well?” | 「為甚麼要賣出表現好的投資？」 | `/conversations/why-rebalance` |
| | “What do fees really cost me?” | 「收費到底花了我多少錢？」 | `/conversations/what-fees-cost` |
| Accounts and tax | “TFSA or RRSP: which should I use first?” | 「TFSA還是RRSP，應該先用哪一個？」 | `/conversations/tfsa-or-rrsp` |
| | “Should I just keep it in a GIC?” | 「不如全部放GIC定期就算了？」 | `/conversations/keep-it-in-a-gic` |
| | “Is an RESP worth it?” | 「開RESP值得嗎？」 | `/conversations/resp-grant` |
| | “Which investments go in which account?” | 「哪類投資應該放在哪個賬戶？」 | `/conversations/which-account-holds-what` |
| Long-term planning | “Will I have enough to retire?” | 「我的錢夠退休嗎？」 | `/conversations/will-i-have-enough` |
| | “When should I start CPP?” | 「我應該幾時開始領取CPP？」 | `/conversations/when-to-start-cpp` |
| | “What if markets fall right after I retire?” | 「如果我剛退休就遇上跌市怎麼辦？」 | `/conversations/retire-into-a-fall` |
| | “How long will my money last?” | 「我的錢可以用多久？」 | `/conversations/how-long-money-lasts` |
| | “How do I save for my first home?” | 「怎樣儲首期買第一間屋？」 | `/conversations/first-home-down-payment` |
| | “What will my family actually receive?” | 「我的家人實際會收到多少？」 | `/conversations/what-heirs-receive` |
| Markets now | “Are markets expensive right now?” | 「現在股市是不是很貴？」 | `/conversations/are-markets-expensive` |
| | “What could the next ten years look like?” | 「未來十年可能會怎樣？」 | `/conversations/next-ten-years` |

Playlists: first meeting with a new investor; a nervous client in a downturn; a GIC is maturing; RRSP season; new to Canada; pre-retiree check-in; retiree income review.

## Design

Two directions were drawn up. **A, "Lantern on paper"**, was built: cool paper, navy ink `#102f50`, and one warm light, amber `#f2b544`, used only on the thing the client should look at (the takeaway, a focus ring, the idea they raised). **B, "Night desk"** (navy surfaces, charts on lit panes) reads well in Present mode but is weaker in a bright branch, heavy on printer ink and harder on older eyes; its one good idea survives as the spotlight.

- Type: Besley for questions and headings, Source Sans 3 for everything else, both served from this site. Chinese uses the device's Hong Kong or Traditional Chinese font.
- Sizes: body text 18px or larger, 24px or larger in Present mode, controls at least 44px tall.
- Chart colours, checked for colour-blind separation: amber `#c9821a` is the idea the client raised, blue `#2a5fa5` is the alternative, grey `#8090a2` is reference, teal `#0aa08f` is a third series when one is needed. Never more than three colours carry data on one chart, and every series is also named in words.
- Every chart has a title and description for screen readers, a "See the numbers" table, and a label: Historical data, Published data, Illustration from history, Hypothetical, or Current rules.

## Content rules, and how they are enforced

| Rule | How |
|---|---|
| Education, not advice; no promise of returns | Wording test over every card in both languages (`tests/meeting-cards.test.mjs`). |
| No fund, bank or fund company named on a meeting page | Name list checked against every meeting page, every card output and the glossary (`tests/meeting-pages.test.mjs`). History uses the S&P/TSX Composite and treasury bills published by Statistics Canada. |
| Every figure has a source, link and date; stale figures are flagged | `data/meeting/facts.json`; the build refuses a figure without them; a visible "May be out of date" flag appears after `stale_after_days`. |
| Bad outcomes as prominent as good ones | Ranges are drawn as wide as the middle line; the GIC card says the portfolio "can end below where it started"; history cards show the worst periods by name. |
| Nothing personal is asked for, stored or sent | No name, email or account field exists; forms never post; scripts make no network calls; local storage holds two keys (the agenda's card names and the Client/Advisor choice). A shared link is reduced to card names and each card's own changed numbers before it is used. All tested. |
| Advisor notes stay with the advisor | They are in the card page, hidden until Advisor view is chosen, and are not shipped to Present mode or the recap at all. |

## Chinese

- Meeting pages are written in Traditional Chinese for Hong Kong and Cantonese readers, beside the English in the same source file, with the standard Canadian-Chinese terms (註冊退休儲蓄計劃, 免稅儲蓄賬戶, 老年保障金, 卑詩省). A test checks that every dollar amount and percentage in a Chinese takeaway matches the English one.
- `/zh/` addresses are unchanged. The edition changed from Simplified to Traditional in place (`lang="zh-Hant"`). There is no separate Simplified edition now.
- The Library's Chinese pages are the earlier machine translation, converted to Traditional characters at build with Hong Kong wording for common terms. One systematic error in that translation is corrected at build: it wrote 美元 (US dollars) for every "dollar" and "$". About 8,150 of 8,335 instances are corrected to 元 or 金額; the rest are in guides that really are about US dollars and are left alone.

## Addresses that existed before

Nothing was removed. All 754 earlier pages are still built at the same addresses, and the structured-note pages are still served by their own service. The list is in `data/redirects.json` and a test checks it against every build.

| Earlier address | Now |
|---|---|
| `/` (one-page planner toolkit) | Meeting home page. |
| `/#why`, `/#contributions`, `/#volatility`, `/#balanced-example`, `/#diversification`, `/#asset-classes`, `/#gic-vs-fund` | Forwarded to the matching card: cash, monthly plan, markets dropped, balanced ride, diversify, asset classes, GIC. |
| `/#sources` | `/sources-and-method` |
| `/#indices`, `/#model`, `/#valuation` and the other workbench anchors; `/?index=…` | `/valuations`, keeping the anchor or query. |
| `/valuations`, `/research/…`, `/research/banks`, `/about`, `/editorial-policy`, `/search` | Unchanged. `/research/` is now titled Library. |
| `/notes…`, `/gics`, `/indices…`, `/probabilities`, `/scenarios`, `/methodology`, `/sources` | Unchanged (served by the structured-note service). |
| `/zh/…` | Unchanged addresses, now Traditional Chinese. |
| `est.tickerlantern.com/…`, `www.tickerlantern.com/…` | Redirect to `tickerlantern.com/…` as before. |

New pages have one address each: `/plan/` and `/plan.html` redirect to `/plan`, `/conversations` to `/conversations/`, and a meeting link keeps its cards and numbers through the redirect.

## Also fixed

- **Daily market-data refresh.** The "Refresh public index observations" workflow had failed every day. First, one Python test passed a script to Node as a command-line argument larger than Linux allows (`OSError: Argument list too long`); the script now goes in on standard input. Second, three checks (`tests/valuation-reference.test.mjs`, `tests/five-year-forecast.test.mjs`, `tests/test_definition_registry.py`) pinned the 8 November snapshot: six markets with a historical exit, and FTSE 100 and Hang Seng among them. The 1 December readings give four, and the model is right to give four. The Edelweiss report refuses the GitHub runner, so FTSE 100 and Hang Seng now have a newer current P/E from Raymond James beside an older ten-year mean from Edelweiss, and different documents cannot share a historical exit. India's 30 November valuation date is also later than its growth forecast's window, so that forecast no longer seeds the default. The checks now test those rules on whatever the snapshot holds, not the count from one day. With the fix, a refresh from this sandbox passed all 1,953 JavaScript and 140 Python checks.
- **Search Console tag** kept on the new home page.
- **Phone header.** An old rule in the search stylesheet stopped the navigation wrapping, hiding three of four sections on a phone.

## Checks run

- `npm test`: all 1,953 checks pass, including 52 new ones for the meeting layer (every calculation rebuilt from its formula, card content in both languages, page structure, privacy, brand neutrality, offline list, addresses, search ranking).
- `python3 -m unittest discover -s tests -p "test_*.py"`: 140 pass.
- `node tests/browser_meeting.mjs`: card controls, language switch with numbers kept, the builder, Present mode keys, sixteen recaps on one page each, four screen widths with no sideways scrolling, and six pages opened with the network cut.

## Open questions and things not confirmed

These need the owner's decision or a later check. None blocks use.

1. **January 2027 update.** The Canada Revenue Agency has published the 2027 amounts (2.6% indexation: TFSA limit $7,500, federal brackets starting at $60,044, $120,088, $186,157 and $265,203). The accounts card already quotes the 2027 TFSA and RRSP limits. The tax tables stay on 2026 until `tax-2027.json` is added in January.
2. **S&P/TSX history ends in September 2023.** That is where the Statistics Canada series stops. History cards say so. A licensed total-return series would remove the need for the assumed 2.5% dividend.
3. **No US or global stock history.** Only Canadian stocks have a public, redistributable long series in the repository. The asset-class card therefore uses stated assumptions, labelled Hypothetical, not history.
4. **Fewer historical exits until Edelweiss is reachable.** The daily refresh publishes again once this fix is on `main`. FTSE 100 and Hang Seng fall back to constant-multiple exits while the Edelweiss report refuses the GitHub runner, and Nasdaq-100 and Russell 2000 stay "retained" (8 November figures) while the Nasdaq dashboard does. A refresh from a machine those publishers accept would restore them.
5. **Library translation quality.** The Chinese Library is still machine translation. The meeting pages are the reviewed part. A native reader should sample the Library before it is shown to a client.
6. **Simplified Chinese was retired.** Say so if mainland readers matter and a separate `/zh-hans/` edition is wanted.
7. **Deploys are automatic** through Cloudflare Workers Builds, connected on 30 November 2026 (see README, Deploy). The GitHub workflow now only runs the tests. Its two Cloudflare secrets are unused and can be deleted; the token stored there was rejected by Cloudflare.
8. **Provinces other than BC.** Tax, probate and the account cards use federal and British Columbia rules only, and say so.
9. **Structured-note pages are a separate application.** They keep their own page design and are still in Simplified Chinese under `/zh/`. This site now relabels that application's header links to the current sections (Conversations, Markets, Library, Research desk) and styles its search link, but a matching redesign needs a change in that application's own repository.
10. **Compliance review.** The cards are written as general education and avoid naming products, but the employer's own review of anything shown to clients is the owner's call.

## Independent check of the figures (30 November 2026)

A second reviewer, who had not seen how the numbers were produced, checked every published figure against the official page and recomputed fourteen worked examples from the stated rules with separate code.

| Checked | Result |
|---|---|
| TFSA, RRSP, FHSA, Home Buyers' Plan limits; RESP grant and contribution limit | Match the Canada Revenue Agency pages. |
| RRIF minimum factors, every age from 71 to 95 | All 25 match the CRA chart ("All other RRIFs" column) and Budget 2015. |
| CPP maximum, early and late adjustments; OAS amounts for October to December 2026 and deferral | Match. |
| Minimum down payment, CDIC limit, BC probate fee, inflation target | Match (FCAC, CDIC, BC Probate Fee Act, Bank of Canada). |
| Federal and BC brackets for 2026, including BC's 5.60% lowest rate | Match canada.ca and gov.bc.ca. |
| BC dividend credits; capital gains inclusion at one half | Match. |
| Fourteen worked examples (GIC after tax, monthly saving, cost of waiting, fees, TFSA or RRSP, RESP, CPP timing, retirement projection, how long money lasts, down payment, probate, estate, sequence of returns, first-home saving) | All reproduce; differences are rounding only. |

Two things were corrected as a result:

1. The CPP average for new recipients ($858.34) was labelled October to December 2026. The official pages date it July 2026. Label and source corrected.
2. The site said the 2027 TFSA limit had not been published. The CRA published it on 26 November 2026: $7,500. It is now recorded with its source and shown on the accounts card.

Noted, not changed:

- The federal dividend gross-up and credit rates come from CRA pages not yet labelled for 2026. They are unchanged since 2019 and agree with a published 2026 rate table. The method page says so.
- BC probate figures are the probate fee only. A court filing fee (reported as $200 for estates over $25,000) is separate; the card says "plus a court filing fee".
- The TFSA or RRSP card applies one marginal rate to the withdrawal. At the default $50,000 of retirement income the 19.6% rate holds only up to $50,363, the top of BC's first bracket. The card states the one-rate assumption.
