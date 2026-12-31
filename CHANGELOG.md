# Changelog

All notable changes to Wealthai will be documented here.
Versions follow [Semantic Versioning](https://semver.org): `MAJOR.MINOR.PATCH`

- **MAJOR** — breaking changes (e.g. DB schema requires migration)
- **MINOR** — new features, backwards compatible
- **PATCH** — bug fixes, visual tweaks

---

## [Unreleased]

### Fixed
- The per-share figures of US stocks (earnings per share, price to earnings, the earnings yields) no longer drift between monthly updates. The share count was a market value up to a month old over today's price; it is now taken once, at the price of the same day. The figures correct themselves at the first market data update after upgrading.

## [v0.13.0] - 2026-12-31

### Added
- News ahead of time (Settings, Omaha; off by default): Wealthai looks up news on each stock you hold once a week, at night, three a night at most, so Omaha's answers wait less for searches. Your AI provider charges for each search; only the company's name is sent. Works where Omaha can search the web (xAI).

### Changed
- The yearly letter has a new look, on the page, on paper and as a PDF: an ink opening with the year and its figures, then the letter in a book typeface.
- The Overview shows the yearly letter as a cover to open, in place of a line of text: near the top while it is due, being written or new, then below the year by year table.

### Fixed
- The printed or saved yearly letter uses the full width of the page. It was squeezed into a narrow strip on the left.
- On iPhone and iPad the letter's button makes a PDF and opens the share sheet, to save, print or send it. Opened from the Home Screen, the app has no print window there and the button did nothing.
- On the narrowest phones (320 pixels wide) the Overview no longer runs off the side: the title of a column in Your businesses takes two lines.
- Foreign companies with an accent in their name, such as Inditex (IDEXY), are found again, and a US receipt whose home listing cannot be found gets its share count from the company's other European listings. Its price tests said "Not enough figures".

## [v0.12.0] - 2026-12-28

### Added

- Share a comparison as an image, with text for a post: the companies side by side with their logos, the main figures of the business and the price, and, if you choose, your value and how many of your tests each passes.

### Changed

- The Compare page shows each company's logo.
- Sharing a card copies the post's text too, to paste where an app such as X keeps only the image.
- The business on a stock's page is easier to read: the tests side by side, a few figures at today's price, and the main rows of the yearly table first, with every figure on request. All the years fit a phone.
- What Omaha found online and the company's reports have a card of their own, What Omaha knows. Each finding is a few lines, opened for its source, a question to Omaha, or Delete. One button, Add a report, keeps a report's text, reads its figures into the table, or both.

### Fixed

- A company's announcements no longer show codes such as `&#xA0;` in their headlines.

## [v0.11.0] - 2026-12-23

### Added

- Compare two to four companies you hold or watch, side by side: returns, margins, growth and debt over the fiscal years all of them have, what each earns for its price, your value, and which of your tests each passes. Open it from the watchlist or from a stock's page. Omaha reads the same comparison when you ask why one rather than another.
- Worth a look also names what is missing on your holdings: a fund without its yearly fee, a stock without your value, and a stock without recent company figures, each with a link to its page. Omaha sees what each holding lacks too.

## [v0.10.0] - 2026-12-23

### Changed

- The watchlist shows how many of each stage's tests pass ("2/4") and marks a stage with an X as soon as one fails, as its page does. A mix of passed and failed tests used to show a dash, like an unknown. On a phone the table now fits the screen: it shows the tests, or the earnings yield when sorted by it.
- Omaha finishes and keeps an answer when you close the page or lose the connection: open the conversation again to see it. A Stop button ends an answer, and stops what it costs; closing the page no longer does.

### Fixed

- On a phone, the business section of a stock with a year read from its report no longer runs past its card.

### Added

- Worth a look, on the Overview: a few cards when something deserves your attention. A company you own or watch reported; prices are below your values by the margin of safety you want; a price or a share of the portfolio crossed a limit you set (on an asset's page, or in Settings for every holding that is not a fund); a holding has no reason written down; a value is more than a year old. Dismiss a card, or ask Omaha about it. The cards themselves use no AI. The database gains two tables (migration 31).
- See what Omaha costs: under each new answer, its cost, tokens and web searches, and in Settings, the month's total by what it was for. The figures are your AI provider's own (xAI gives a cost; others only tokens). The database gains a table (migration 30).
- Omaha writes you a letter once a year, from December: how your businesses did, your decisions and whether their reasons hold, what you thought each was worth, the mistakes, and what to watch next year. Add a note of your own first if you like. It rests only on what Wealthai recorded, is kept to read again in later years, and prints. The database gains a table (migration 29).
- Keep the text of a company's reports, and Omaha looks up what management said in them: on a stock's page, "Keep a report for Omaha" takes a PDF. Omaha answers with the report, section and page. Only the text is kept, on your server; a question sends the few passages that match it. The database gains two tables (migration 28).
- ETFs and funds get their own check, on their page and in the review before buying: the yearly fee, whether the price held up while the fund paid out, and its return against your benchmark over the same time. Income shows what companies and what funds pay apart, and says when a fund's price fell while it paid.
- Your value per share says when it needs checking: the company reported since you set it, a fiscal year ended, or it is more than a year old. Press "Still right" or change it. Earlier values are kept with the price of their day and listed on the asset's page, and Omaha sees both. The database gains a table (migration 27).
- Review a purchase before you make it: on an asset's page, look at the checklist, the price against your value and the weight it would have, write why in a sentence, and choose Buy it or Not now. The decision is kept with what was known that day, and a buy can name the one it came from. The database gains a table (migration 26).
- The Overview and Activity point out entries that make your returns wrong: a trade recorded far from the market price of its day, and cash that was below zero for a while because a deposit is dated too late. Fix it, or press "It is right". The database gains a column (migration 25).
- Omaha helps you write why you own something: "Let Omaha ask you" on an asset without a reason asks a few questions, one at a time, and puts your answers together for you to edit and save. It adds nothing of its own.
- Omaha checks facts on the web (xAI's web search) instead of relying on what it remembers: recent results, news, financing, management. What it finds about a company is kept with the source, the date the source gives and the day it checked, listed on the stock's page where you can delete it, and used again in later conversations with its age. Only the search query is sent. With xAI it is on after you upgrade, and xAI charges for each search and the pages it reads; a search takes two steps at most. `AI_WEB_SEARCH=false` turns it off.

## [v0.9.0] - 2026-12-20

### Added

- Settings, Your profile: your goals, horizon, circle of competence and own rules in your words, the cash cushion you want, and the margin of safety. Omaha reads it in every conversation and holds you to it. When you tell Omaha something lasting about yourself, it can propose a note; the chat shows Remember and Dismiss, and nothing is kept until you press Remember. Notes are listed in Settings, where you can remove them. The profile goes to the AI provider whenever Omaha is on, even with ratios only.
- A stock's page shows two figures over the years shown, never tested: the return on retained earnings (how much yearly earnings per share grew for each dollar per share kept instead of paid out) and the lowest and highest gross and net margins. The years table adds dividends paid and the shares at each year's end, and an annual report year can give both. Omaha weighs them in its step 2. Company figures pick these up at their next monthly refresh.
- Settings, Your profile: the margin of safety you want, 25% by default. "Price below your value" now passes only when the price is at least that far below your value, and says so ("12% below your value; you want 25%"). Before, any discount passed.

### Changed

- Omaha answers as your investing partner, after its charter (`docs/omaha.md`): it reasons by your rules and the four steps, gives its opinion against them, makes the case against, and labels what it knows beyond your figures as general knowledge. Simple questions stay short; decisions and reviews are worked through and thought over harder. Test my thesis is now a review before a decision: the four steps, the case against, a pre-mortem, then Omaha's opinion. An empty chat offers questions that ask it to think.
- A company whose latest year has no debt figure (Nasdaq leaves it out when there is none) has its debt judged on interest cover instead of shown as unknown.
- A company whose equity fell to zero or below, usually from buying back its own shares, no longer fails the checklist for it: return on equity is not judged (shown as "Not meaningful"), return on invested capital and "profitable every year" judge the business, and debt is judged on interest cover alone. Equity lost to losses still fails.

## [v0.8.0] - 2026-12-19

### Added

- A stock's page can read a fiscal year from the company's annual report (PDF, up to 25 MB) when Yahoo Finance does not have it yet: Omaha copies the year's figures from the financial statements, you check and correct each one, and the saved year counts at once in the years table, the checklist, per-share figures and the Adviser's answers, marked as from the report until the market data has that year. Only the statements' text is sent. PDFs locked only against editing, as many company reports are, can now be read here and as fund fact sheets.
- Income: a Results view beside Dividends lists the coming earnings dates of every stock you hold or watch, by month, marked held or watched and estimated, and says which have no date yet and why (not announced, or no source for over-the-counter listings).
- Holdings: the Companies view of How it's spread can show every company, not only the first ten (Show all, Show fewer).
- A fund's split can be read from the issuer's holdings spreadsheet (.xlsx or CSV), linked or uploaded, as well as from a PDF or web page: Harvest's monthly HHIS.xlsx gives all 20 holdings with their sectors, where the yearly fact sheet gave a top 10.
- US stocks reporting more than four weeks out now show their next earnings date, from Nasdaq's per-stock lookup, marked "estimated" in the watchlist and on the stock page until the company sets it. Over-the-counter listings still have none.
- From the company, on a stock's page: its latest releases on the newswires (results, dividends, appointments, deals), headlines as written, each opening the release at TMX Money. Toronto and US listings; one release sent on several wires shows once, and law firms' class-action notices and other companies' releases are left out. Not market news or commentary.

### Changed

- The Adviser is now called Omaha, after Warren Buffett's home town, and its button shows a shield standing in water (his "moat") instead of a compass. Saved conversations and settings are unchanged.
- The share card's checklist shows each test's figure, subtle, beside it (lowest return on equity, debt to equity, the yields against the Treasury's, how far the price is from your value), under plain "Business" and "Price" headings without an overall verdict line. Under the price, up to four figures the tests do not show: P/E, dividend yield, gross and net margins, or interest cover.
- Test results are marked like a school test: a green check in a box for passed, a red X for failed, a grey dash for unknown. The watchlist sums up each stage in one box, Business over Price: a green check when every test passes, a red X when every test fails, a grey dash when it is mixed, with each test and its figure on hover; the stock page and the share card use the same marks.
- The checklist is the Buffett guide's funnel: two stages, the business and then its price, each passed only when every test in it passes. The price stage adds a test, the price below your value. The watchlist shows how far each business gets and the test where it stops, and sorts by it; the stock page, the share card and the Adviser show the two stages. The watchlist and owner view API's `checklist` is now `{ stages: [{ key, passed, tests }] }`, without the count.
- Owner earnings follow the Buffett guide: income before one-time items, plus depreciation, less the capital spending estimated to maintain the business, plus or minus the change in working capital. Starting from income instead of cash from operations keeps shares paid to staff a cost (Amazon's owner earnings yield falls from 1.8% to 0.8%, Disney's below the Treasury yield). The years table adds depreciation and working capital. Every stock's yearly figures are fetched again after upgrading.
- The checklist follows the Buffett guide: six tests in place of eight. Return on equity must reach 15% every year shown, not on average; return on invested capital (operating earnings less tax over debt plus equity) of 15% every year replaces return on assets, so a return on equity built on debt or buybacks fails it; debt passes below 0.5 times equity, or up to 1.5 with operating earnings covering interest 4 times or more. Revenue growing and shares bought back are no longer tests. The years table adds return on invested capital, gross margin and interest cover. Every stock's yearly figures are fetched again after upgrading. The checklist's test keys change (`debt`, `returnOnCapital`; `lowDebt`, `returnOnAssets`, `revenueGrowing` and `buyback` are gone).
- Owner earnings subtract only the capital spending estimated to maintain the business, not what is spent to grow it, so a company investing heavily (Amazon, Google) no longer looks as if it earns almost nothing. The years table shows capital spending and the part that maintains the business. The owner earnings test of the checklist uses the new figure, so some results change. Every stock's yearly figures are fetched again after upgrading.
- A stock's share card shows its record over the years: the earnings yield with the owner earnings yield under it, return on equity averaged over the years, debt, and how many years it was profitable, in place of one year's figures and revenue growth.

### Fixed

- A stock bought over the counter whose company Wikidata lists on no exchange (Yubico's YUBCF) now gets its country from its home listing's exchange (Stockholm: Sweden), and with it the share count, earnings per share and the checklist's price stage.
- Yahoo's income before one-time items is no longer used when those items move income by more than a quarter, the same way, every year: they are not one-time. Enel's earnings yield showed 0.6% from Yahoo's figure; it now uses net income.
- Company figures that came without a share count or market value are fetched again the next day instead of a month later, so a missed answer no longer blanks a stock's yields for a month.
- Owner earnings take lease payments off for companies outside the United States, which report under IFRS: there rent shows up as depreciation (added back) and lease principal paid under financing, so it dropped out. Estimated from the lease principal due within a year, and shown in the years table. Transat's owner earnings yield falls from 111.7% to a loss. Every stock's yearly figures are fetched again after upgrading.
- A receipt traded over the counter (Enel's ENLAY, Leonardo's FINMY) gets its country, sector, website and logo through a listing of the same name elsewhere, and from its country its home listing's share count, earnings yield and dividends. Such stocks already added are looked up again after upgrading.

## [v0.7.0] - 2026-12-15

### Added

- The watchlist checklist has an eighth test, return on assets of 7% or more on average: what the whole business earns, however it is paid for. A high return on equity from a thin layer of equity no longer passes on its own, as with Lenovo (about 3% on its assets). Banks and insurers skip the debt and assets tests, which say nothing about them, and the asset's figures show return on assets for each year.
- The checklist leads an asset's business figures, price tests apart from business tests, each with the figure it used: Toyota's return on equity fails at a 10.7% average, its revenue passes at +14.1% since 2023. An unknown test says why, such as a bank or insurer, or a Treasury yield not known yet.
- A stock's share card can carry its checklist: how many of the eight tests it passes and which, beside your words and the price. Off by default in the share sheet.
- The Adviser reads the checklist: on a business and on the watchlist, each test with its result and figure, in the order the watchlist shows. Asked why a stock leads the list, it can say which tests it passes and which it fails.

### Changed

- The checklist in `GET /api/portfolio/watchlist` and an asset's owner view has eight tests, `returnOnAssets` fifth, and each test carries what it measured (`value`, `against`, `years`, `since`, `owing`) and, when unknown, a `reason`. An agent reading the tests by position takes them by `key`.

## [v0.6.0] - 2026-12-14

### Added

- Share an asset, watched or owned, as an image card for X: why you would buy it or own it in your words, the price against your value, and a few facts about the business or fund. Your words and your value can be left out, and the post text is ready with the cashtag or your own. Nothing about your money is on it.

- Yearly company figures for stocks Nasdaq has none for, every TSX listing among them: up to five fiscal years from Yahoo Finance, in the company's reporting currency, with the share count from TMX Money or Nasdaq. Transat, BCE, Dollarama and the like now have their business years, ratios and owner earnings like a US stock.

- Earnings per share and earnings yield leave out one-time items for stocks with yearly figures from Yahoo Finance, which shows the year's income without them under net income. Transat's gain on its debt in 2025 no longer shows as a 352% earnings yield on a business that lost money.

- US stocks with figures from Nasdaq leave out one-time items too, as Yahoo Finance counts them, so the watchlist compares every stock on the same basis.

- The watchlist ranks businesses by a checklist of seven tests: earnings and owner earnings yields above a 10-year Treasury, debt below equity, return on equity of 15% or more, profitable every year, revenue growing, and more shares bought back than issued. It shows how many pass, such as 5/7, on each row, each result on the asset's page, and sorts by it first; earnings yield and your value remain as sorts.

### Changed

- `GET /api/portfolio/watchlist` answers `{ rows, bondYield }` instead of a list, with each row's checklist; an agent reading it takes `rows`.
- Why you own it reads as you wrote it: the reason as text and your value per share as a figure, changed from one sheet through the edit button in the panel's heading. While either is empty, the panel says what goes there, with a button to write it.

### Fixed

- ADRs such as Toyota (TM) and Lenovo (LNVGY) take what their US listing lacks from the company's home listing: Toyota's dividends since September 2025, missing from Yahoo's US history, and Lenovo's share count, so its earnings yield is known. Estimated amounts give way to the ADR's own once Yahoo has them. A dividend to record from one of these says it is an estimate, as the depositary's fee and conversion change what is paid.

- Per-share figures of a TSX company with more than one class of shares count all of them: Bombardier's earnings per share were 12% too high from its class B shares alone.

- The owner's figures no longer mislead after a one-time gain or loss: return on equity and net margin leave it out like earnings per share (BCE's 2025 return on equity is about 14%, not 27%). A fiscal year with only a buyback figure is no longer shown, and price to book is unknown for a company whose equity is below zero instead of a negative multiple.

## [v0.5.3] - 2026-12-13

### Added

- Remove a price you set by hand from the asset page. The line under the price chart names each one, with its date, and removing it fetches the source's close for that day again.

## [v0.5.2] - 2026-12-13

### Added

- Sort the watchlist by your value, to see what trades furthest below it first; earnings yield stays the default. A price below your value is now in bold on the watchlist and the asset page, and one above it stays quiet. The green and red these lines asked for never showed.

### Changed

- Holdings no longer shows each holding's change since yesterday under its value. The Overview still shows the day's change with Chart first.
- With amounts hidden, every page now says so above its title, not only the Overview, Income and Results; on a phone the top bar shows only the icon. The Overview and Income lose their filler line above the title.

### Fixed

- Results said "Nothing in this range" with no range chosen; it now says there is nothing to report yet.
- Account cards three across: Cash and Unrealized ran into each other and "Not counted" ran past the card; the figures now take a second row when narrow, and the edit button stays beside the title on every card.
- The Adviser button no longer covers the last line of a page on wide screens.
- Searching a Toronto class share as Toronto writes it (BBD.B, RCI.B, CTC.A) found nothing or another company: Yahoo spells it BBD-B.TO. The search now tries both and lists the Toronto share first.

## [v0.5.1] - 2026-12-12

### Changed

- Recording a sale says how long you have held the asset in that account, next to why you own it, while you can still change your mind. A full sale and a later buy start the count again.
- Activity starts with the transactions sooner: the filters share a line with the account selector, the count is gone, and each row gives the day without the year the month heading already shows, so the account fits on a phone.
- The Overview's chart covers 1Y, 5Y or All, as an asset's price does, and opens on 5Y: years before days. 1M and YTD are gone from the app (the API still takes them). Its ranges and Activity's filter are the same quiet switch as the app's other views; chips stay for choices made in a sheet.
- Settings is simpler. The benchmark shows what it is, with Use the S&P 500, Change (the asset picker, your own assets first) and No benchmark, instead of a list of every asset. The Overview's layout has its own section, Long view or Chart first, and the long view is now the default. Privacy and Appearance are one section, On this device. Refresh now is an ordinary button, and each note sits right under its choice.

### Fixed

- A mistyped or old address said "Coming soon" for a section that does not exist; it now says Not found, with a way back to the overview.

## [v0.5.0] - 2026-12-12

### Added

- Cash converts like a broker does: a US share bought in a Canadian-dollar account takes Canadian dollars at that day's ECB rate, instead of leaving the dollars below zero. An account that has a deposit in the trade's currency keeps paying from it.
- Leave an account out of All accounts: untick it in Settings, Accounts (or in its sheet). It drops out of everything shown for all accounts: totals, returns, income, Activity, asset pages, the watchlist and the Adviser; it is marked "Not in totals" in the account selector and still shows its own figures when you choose it. At least one account stays counted.
- Share the Overview's chart as an image, from the share icon beside Growth and Value. The image is the chart panel as you see it: the same lines, figures and legend. A preview, then Growth or Value, the range, the benchmark's line, and amounts, off by default and kept off when amounts are hidden.
- The S&P 500 itself as a benchmark, dividends reinvested, as Berkshire's letters measure: one tap in Settings (Yahoo's total return index, converted to your currency each day), named "S&P 500" on the Overview. Choosing the price index (^GSPC or ^SPX) now warns that it leaves dividends out.
- Record a dividend by what landed in your account: the sheet takes the amount before tax and what you received, and works out the tax withheld (or the other way round), so taxes kept at the source show in your results.
- A fund's MER on its page, with about what it costs you a year on today's value. Read from the fact sheet with its split, or typed in. It is already inside the fund's price, so it is shown, never subtracted again.

### Changed

- The total value card gives the total return as a percentage too, over the money you put in, net of what you took out. Privacy mode hides the amount and keeps the percentage, so the card still tells you how you are doing.
- Your businesses on the Overview is now one table, as in Berkshire's letters: the earnings you own and their yield, then each company's share of them, so a loss-maker shows itself, and the funds and stocks left out are named. The averaged return on equity and debt to equity are gone from it; each stock's page has its own.
- Tables no longer draw a stray line under their last row's label.
- A calmer chart on the Overview: Growth or Value is a small switch beside the title, the ranges are one row, and one line gives the range's figures with one kind per view: in Growth your time-weighted return next to the benchmark's, both over the range; in Value the gain in money and the money-weighted return. Each line's value now sits beside its name in the legend and follows your finger.
- A calmer total value card on the Overview: the value, then the total return (and the day's change in the today-first layout) as plain coloured lines, with the prices' date in a corner that turns amber when prices are more than four days old. The long view no longer repeats the yearly return that Year by year shows right below.
- One account selector instead of a row of account chips on each page: a button under the title of the Overview, Holdings, Income, Results and Activity opens a list of your accounts with their value and share. The account you choose stays chosen as you move between those pages and after a reload, until you pick All accounts again. Archived accounts are no longer offered on Activity.
- Income on the Overview reads in plain lines: what was paid to you in the last 12 months first, then what to expect and the next payment. Dividends to record moved to the top of the Income tab; the Overview keeps a line saying how many wait, which opens it. The link to the Income tab is named All income.
- A calmer Income tab: one panel for the year's cash, Coming or Received, with the figure, a bar per month that opens its month, and each month's payments with its total; then each holding's yield. A dividend without a pay date yet counts on its ex-date. Earnings dates stay on each asset's page and the watchlist.
- The Overview's results are one short list that adds up to the total return on the value card: the price change on what you hold, gains from selling, and dividends and interest. Under it the costs: fees, tax withheld at the source, and your funds' MER a year. The four tiles are gone.
- Your return on the Overview has no button in its head: it reads since the start, and a link at its foot opens Results, now named for what it is, gains, dividends and fees each year for your tax return. Results shows years only; quarters and months are gone.
- What you own on the Overview is a short list with no buttons: your six largest holdings and your cash, each with its share of the whole, then the rest in one line. How your money is spread (the companies inside your funds, sector, country, currency) moved to the Holdings tab, under your holdings, and follows the account you choose. Sector and country name the holdings that have none set, each a link to fill it in. The Account and Asset class views are gone: the account selector and the holdings table already show them.
- An asset's page reads in an owner's order: your position, why you own it, the business (or what the fund holds), dividends, and the price last. The position is one panel in lines that add up, like Your return on the Overview, instead of nine tiles; lines with nothing in them are left out, and the weight is gone (Holdings has it). The price chart opens on 5 years, with 1Y, 5Y and All. Set a price moved from the header to under the chart, with where the prices come from.
- An asset's dividends and its business figures are short lists instead of tiles. Dividends and dates gives how often it pays, the next ex-date with its amount and pay date, and the next results only when known; Your payments lists only the dividends paid while you held units. The business no longer repeats return on equity and debt to equity under the years that already show them.
- The watchlist leads with what each business earns for its price: sorted by earnings yield, with P/E under it and "Loss" for a loss-maker, so it works without a value of your own. Your value is optional: set on an asset's page, it shows under the price as how far below or above it is. The day's change is gone, and on a phone the earnings yield now shows instead of the empty margin.

### Fixed

- A fact sheet with sectors but no countries (or the other way round) no longer drops the countries TMX Money gives for the fund. Each list keeps TMX's until the fact sheet gives its own, and the fund's page says which came from TMX.
- A watched asset you do not hold no longer asks why you own it: its page asks why you would buy it and what price you would pay, the reason is kept when you buy, and the Adviser's thesis test treats it as a candidate.
- A dividend the market data listed twice, a day apart, stayed "to record" however many times you recorded it. The two now count as one payment.
- The Overview's fees line no longer counts tax withheld on dividends as a fee.

## [v0.4.0] - 2026-12-10

### Added

- The Adviser (optional, off by default): a chat with an AI model (xAI's Grok by default, any OpenAI-compatible endpoint) that reads your portfolio through read-only tools and answers the way Warren Buffett thinks about owning businesses. It never predicts prices or says buy or sell, and it records nothing. Set `AI_ENABLED`, `AI_API_KEY` and `AI_TEXT_MODEL`, then turn it on in Settings. It sends weights, returns and ratios, never your amounts, unless you choose "Amounts too". Conversations are kept, with their focus, in the database and backups until you delete them. Ask it from the round button on any page: it knows the page you are on (an asset, an account, Income, the Watchlist), offers three questions that fit, streams its answer, and keeps earlier conversations to carry on or delete; an asset's page says how often you talked about it.
- Test my thesis: under "Why I own it" on a stock's page, the Adviser restates your reason, sets the figures that support it against those that cut against it (each with its year), asks at most five questions (how the business earns its money, what would prove you wrong, whether your value is still current) and gives the margin of safety to your own value. It questions; it gives no verdict.
- ETF and fund fact sheets: on a fund's page, paste the issuer's fact-sheet link or upload the PDF, and the Adviser reads its sector and country weights into a table you check, correct and save; or type them by hand. What you own by sector and by country then spreads each fund over its split instead of counting it as Not set. The split shows its date and is marked when older than a year. Only the fact sheet's text is sent to the AI. Backups include the splits.
- A fund's largest holdings: the same fact-sheet read also copies out its top holdings (a single-company income fund is named by its company), saved with the split. What you own > Underlying then shows each company once, with its direct share and its share through each fund, and how much of each fund its listed holdings cover. Holding Amazon directly and through a fund shows one Amazon line.
- TSX-listed ETFs get their sector and country split from TMX Money on their own, weekly, with no key and no AI. A split that cannot describe the fund (a negative weight from leverage or hedges, more than 20% unnamed, or weights that do not make 100%) is not used: the fund stays Not set and its page says why. Your own split, from a fact sheet or typed, always wins; clearing it goes back to TMX's.

## [v0.3.0] - 2026-12-09

### Added

- Dividends from the market data: paid dividends on units you held are suggested on the Overview, to record with one tap or dismiss; nothing is added on its own.
- Income page (`/income`): each holding's yield, yield on cost, expected income for the next 12 months and next payment, and a calendar of ex-dividend dates, payments, earnings dates and received dividends.
- Pay dates, upcoming dividends and earnings dates from TMX Money for TSX listings and from Nasdaq for US listings, weekly and keyless; other listings get estimated payments from their history.
- The asset page shows the yield, yield on cost and next payment under its dividends.
- A benchmark (Settings, any asset, held or not): the value chart shows the same money in it with its return, and a Year by year table compares each calendar year's time-weighted return with it, dividends reinvested, as Berkshire's letters do with the S&P 500.
- Owner's view on each stock's page: four years of the business from Nasdaq (US) or today's figures from TMX (Toronto), with return on equity, margins, debt, owner earnings and buybacks; earnings per share and earnings yield; the earnings you own; your own value per share with the margin of safety; and why you own it, shown again when you sell.
- Earnings you own on the Overview: your share of the companies' profits, paid out or not, and how much of it they keep.
- Every figure tile has an "i" that explains what it measures in a small bubble: on hover with a mouse, on a tap on a phone.
- Dividend yield: its own tile on a paying asset's page, and a Yield column on Holdings.
- Watchlist: businesses you would like to own, with the price against your own value (margin of safety), earnings yield, return on equity, dividend yield and the next results date. Watch with the star on any asset's page; watched stocks get their dividends, earnings dates and company figures, and their coming dates appear in the Income calendar marked "Watching".
- Dividends and dates on each asset's page, held or watched: how often it pays, the next ex-date and results, each year's dividends per unit with their growth, and five years of dividends, each marked recorded or not, with Record for one you missed.
- Long view (Settings): the Overview opens on the years and the value since the start, without the day's change.

### Fixed

- Income calendar: a payment's amount shows once, on its pay date; its ex-dividend date says when it is paid, so a monthly payer no longer looks like it pays twice a month.
- ETFs get their issuer's logo, from the brand their name starts with (Vanguard, iShares, BMO, Harvest and others).
- TSX stocks that Wikidata cannot match (Transat, TRZ.TO) take their sector and website, and so their logo, from TMX Money; TMX's blank ratios for a company losing money are unknown instead of 0. Stocks already added are looked at again once.
- Overview: an account with nothing in it keeps the account choice on top, to go back to the others.
- A price refresh no longer stalls the app while it stores years of prices: each asset's closes, dividends and rates are written in one go.
- The Holdings table fits a phone screen again instead of scrolling sideways.

### Changed

- Overview: Your businesses shows the stocks held as one business (earnings owned, earnings yield, the part kept, return on equity and debt to equity, weighted by value); income is one line; allocation and the largest holdings are one panel, What you own, offering only groupings with two groups or more.
- Overview: the chart can show growth (100 grown by the time-weighted return, next to the benchmark's), which the long view opens on, so later deposits do not shape the line; the results are four tiles with the fees in a line under them.
- Overview: the total shows the total return and the yearly return since the start next to the benchmark's; the year-by-year table shows the last five years (all on request); the range's returns sit on one line.
- A coin's price currency can be changed in its edit sheet (Priced in) while it has no transactions; its prices are fetched again in the new one.
- Navigation: Overview, Holdings, Watchlist, Income and Activity. Income is a tab of its own; on phones Accounts moves into Settings (a section that opens in place to add or edit accounts), and on wide screens it sits next to Settings.
- Sectors use the 11 GICS names everywhere: names from the sources are translated (Finance becomes Financials, Technology becomes Information Technology), stored sectors are converted once on upgrade, and the edit sheet offers them as a menu.

## [v0.2.0] - 2026-12-09

### Added
- Value over time: a chart on the Overview with 1M, YTD, 1Y and Max ranges, the money put in as a dashed line, and the range's gain next to today's change. Also at `GET /api/portfolio/history`.
- Time-weighted and money-weighted returns for each range, for the whole portfolio or one account.
- Results by period: realized results per asset, dividends (gross, withheld, received), interest and fees per year, quarter or month, or between two dates, with a CSV export. Also at `GET /api/portfolio/periods`.
- Cash per account: turn on Track cash and the account's cash, replayed from its deposits, trades, income and fees, counts in the value, the chart, the allocation and the returns.

### Changed
- Price history reaches five years back for stocks, ETFs and funds and a year for coins, not just to the first trade, and the asset page has a 5Y range. Existing assets fill in on the next refresh.

## [v0.1.0] - 2026-12-09

### Added
- Accounts (broker, exchange, wallet, bank, pension) with their own currency and cost method: average cost or FIFO.
- Assets from Yahoo Finance (stocks, ETFs, funds) and CoinGecko (coins), found by search, or described and priced by hand.
- Transactions: buy, sell, transfer in and out, split, staking reward, dividend with withheld tax, interest, fee, deposit, withdrawal. No change may sell more than an account held.
- CSV import with a preview, broker column and type names, decimal commas, and duplicate detection.
- Daily prices and ECB exchange rates, fetched at start, every four hours and when assets or trades are added; manual prices win over fetched ones.
- Overview, Holdings, asset pages with a price chart, Activity, Accounts and Settings, in one base currency, with realized and unrealized results, fees, dividends and allocation by class, account, currency, country and sector.
- A stock's country (Wikidata) and sector (Nasdaq) are filled in on their own, once; values typed by hand stay.
- Asset logos: a stock's site icon or a coin's image, fetched once by the server and served locally; initials when there is none.
- Each account is shown in its own currency (value, cost, unrealized); the whole portfolio is totalled in the base currency.
- Privacy mode hides amounts on screen, per device.
- REST API for everything, with read-only API keys for agents. Backup and restore.

[Unreleased]: https://github.com/sette7blo/wealthai/compare/v0.13.0...HEAD
[v0.13.0]: https://github.com/sette7blo/wealthai/compare/v0.12.0...v0.13.0
[v0.12.0]: https://github.com/sette7blo/wealthai/compare/v0.11.0...v0.12.0
[v0.11.0]: https://github.com/sette7blo/wealthai/compare/v0.10.0...v0.11.0
[v0.10.0]: https://github.com/sette7blo/wealthai/compare/v0.9.0...v0.10.0
[v0.9.0]: https://github.com/sette7blo/wealthai/compare/v0.8.0...v0.9.0
[v0.8.0]: https://github.com/sette7blo/wealthai/compare/v0.7.0...v0.8.0
[v0.7.0]: https://github.com/sette7blo/wealthai/compare/v0.6.0...v0.7.0
[v0.6.0]: https://github.com/sette7blo/wealthai/compare/v0.5.3...v0.6.0
[v0.5.3]: https://github.com/sette7blo/wealthai/compare/v0.5.2...v0.5.3
[v0.5.2]: https://github.com/sette7blo/wealthai/compare/v0.5.1...v0.5.2
[v0.5.1]: https://github.com/sette7blo/wealthai/compare/v0.5.0...v0.5.1
[v0.5.0]: https://github.com/sette7blo/wealthai/compare/v0.4.0...v0.5.0
[v0.4.0]: https://github.com/sette7blo/wealthai/compare/v0.3.0...v0.4.0
[v0.3.0]: https://github.com/sette7blo/wealthai/compare/v0.2.0...v0.3.0
[v0.2.0]: https://github.com/sette7blo/wealthai/compare/v0.1.0...v0.2.0
[v0.1.0]: https://github.com/sette7blo/wealthai/releases/tag/v0.1.0
