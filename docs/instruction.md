# Wealthai Product Specification

This is the authoritative description of what Wealthai does. When code and this
document disagree, fix the code, or update this document in the same change when
the issue changes product behavior.

## 1. Purpose

Wealthai is a self-hosted portfolio tracker for one household. It records what
was bought, sold and earned across brokers, exchanges and wallets, prices it
daily, and shows what the portfolio is worth, what it has made and how it is
spread. Everything is reachable through a REST API, so scripts and agents can
read the portfolio (and, with a full-access key, record transactions) the same
way the web app does.

Wealthai tracks; it does not advise, trade or connect to a broker account.

## 2. Principles

- Transactions are the ledger. Every figure is replayed from them (ADR 003).
- The whole portfolio is totalled in one base currency, and each account in
  its own currency, both converted at ECB rates.
- Free public sources for prices, behind swappable providers; any price can be
  set by hand, and a missing price is shown as missing, never as zero.
- Privacy: only symbols, ISINs and company websites are sent to price, profile
  and logo sources. Privacy mode hides amounts
  on screen. Omaha, the optional AI adviser (9.12), sends ratios, not amounts, unless
  the owner allows it.
- No login. Meant for a home network or behind the owner's reverse proxy.

## 3. Profile

- `baseCurrency` (three-letter code, default `EUR`): every total is shown in it.
- `benchmarkAssetId` (default none): the asset the portfolio is compared with
  (9.9). Any asset; a benchmark that is not held is priced from the first
  trade, like a holding, and choosing one starts its price refresh.
- `longView` (default on): the Overview leads with the years and the value
  since the start, and leaves out the day's change (10.1). Off, it shows the
  chart first, with the day's change and the yearly return on the total value
  card.
- Privacy mode and the theme are per device, kept in the browser.

## 4. Accounts

An account is one place assets are held: a broker, an exchange, a wallet, a
bank, a pension, or other.

- Fields: name (unique, case ignored), kind, currency, cost method (`average`
  or `fifo`), track cash (9.7), notes, archived, in totals.
- The currency is the default for cash moves recorded without one.
- The cost method decides which cost a sale takes (7.3).
- An account with transactions cannot be deleted; it can be archived, which
  hides it from filters and keeps its history and figures.
- In totals (on by default) counts the account in the whole portfolio. One
  left out drops out of everything shown for all accounts: value, returns,
  history, results, income, look-through, Activity (`GET /api/transactions`
  without an account), each asset's page (position, accounts, transactions,
  dividends), the watchlist and Omaha. It is still reported in full when
  chosen alone, and the account list keeps it with no share of the whole
  (`share` null). At least one account stays counted (409). Settings ticks each
  account in its list.

## 5. Assets

An asset is anything held: a stock, ETF, fund, bond, coin, commodity or other.

- Fields: symbol, name, kind, currency, provider, provider id, ISIN, country,
  sector, website (kept as a bare host, like `amazon.com`), and a logo.
- The owner's notes: a value estimate per share in the asset's currency (more
  than zero, dated the day it is set; clearing it clears the date) and a
  thesis ("why I own it", up to 2000 characters). Wealthai never estimates a
  value itself.
- Every value is kept: each set, confirmed (`POST /api/assets/:id/confirm-value`,
  the owner saying it still holds; 409 without one) or removed, with its day,
  the price that day and the currency. The last change of a day replaces the
  others of that day. Saving the same value again is not confirming it.
- Watched (on the watchlist, 9.11) since a day, held or not.
- An ETF or fund's split by sector and by country, and its largest holdings
  (9.13): percentages of the fund, with the date they are as of and where they
  came from.
- A coin's currency (what CoinGecko prices it in) can be changed while it has
  no transactions: its stored prices are dropped and fetched again in the new
  currency, and the value estimate, set in the old one, is cleared. A stock's
  is its listing's; a manual asset's is fixed.
- The logo is the website's square icon (Google's favicon service), or a coin's
  image from CoinGecko. The server fetches it once, keeps it in the database
  and serves it from `/api/assets/:id/logo`; the browser never asks a third
  party. Only PNG, JPEG, GIF, WebP and ICO are kept, never SVG. Changing the
  website fetches a new one. Without a logo the asset shows its initials.
- Providers:
  - `yahoo`: stocks, ETFs, funds. Found through Yahoo Finance search; name,
    kind and trading currency come from the source. European listings carry an
    exchange suffix (`VWCE.DE`). A Toronto class share typed as Toronto writes
    it (`BBD.B`) is also searched as Yahoo writes it (`BBD-B.TO`), and found
    first.
  - `coingecko`: coins. Found through CoinGecko search; priced in the currency
    chosen when added (default USD).
  - `manual`: described by hand, priced by hand.
- An asset can be added once per provider id; a second add answers 409 with the
  id of the existing one.
- Country and sector feed the allocation (9.3). For a Yahoo stock they are
  looked up once (6) and fill only empty fields; anything typed by hand stays.
  ETFs, funds and coins have no single country or sector and are set by hand.
- Sectors are the 11 GICS sectors (Communication Services, Consumer
  Discretionary, Consumer Staples, Energy, Financials, Health Care,
  Industrials, Information Technology, Materials, Real Estate, Utilities).
  Names from the sources (Nasdaq's "Finance", Morningstar's "Financial
  Services") are translated on the way in; a name the list does not know is
  kept as given and named in the refresh status. The edit sheet offers the 11
  as a menu.
- An asset with transactions cannot be deleted.

## 6. Market data

- Daily closes per asset and daily exchange rates (one euro in each currency,
  ECB reference rates through the Frankfurter API).
- A refresh fetches exchange rates, then each priced asset. An asset's history
  starts at the earlier of its first trade and five years back (Yahoo) or a
  year back (CoinGecko, which gives at most 365 days without a paid plan). It is
  fetched in full once, and again only when that start moves more than a week
  earlier (a backdated trade, an import); the start asked for is remembered, so
  a source with less history is not asked again. Otherwise a refresh fetches
  from the last stored close.
- Refreshes run at startup, every four hours, when an asset is added, and when a
  transaction is recorded for an asset. Settings can start one. Only one runs at
  a time; a full refresh asked for during another full one shares it.
- Each Yahoo stock not yet looked up gets its country and website from Wikidata (by ISIN,
  or by ticker on the exchange its Yahoo suffix names; nothing when two
  companies match) and its sector from Nasdaq's company profile (by its US
  ticker). An ETF gets only its issuer's website, from the brand its name
  starts with (Vanguard, iShares, Harvest...), for its logo. A TSX or TSX
  Venture share Nasdaq does not know takes its sector,
  and its website when Wikidata has none, from TMX Money; it gets no country
  from it. A US ticker Wikidata does not know, as a receipt traded over the
  counter (ENLAY, FINMY), is searched on Yahoo by its name: the first three
  listings of the same name on an exchange Wikidata knows are looked up there
  in Yahoo's order until one gives the company (Enel on Milan), and Yahoo's
  sector is used when Nasdaq has none. When Wikidata knows none of them
  (Yubico), the country is that of the first one on a home exchange, an
  exchange of one country other than Frankfurt or Xetra, which list
  companies from everywhere (Stockholm: Sweden). Its country then makes it a foreign
  receipt with a home listing. A stock is looked up once; a source that fails is tried again on the next refresh.
- Dividends: Yahoo's chart answer carries each asset's past dividends per
  share by ex-date, so they are kept with every price fetch (split-adjusted,
  like the closes). Once a week, for each Yahoo stock or ETF with trades or
  watched (9.11), the
  exchange's own data adds pay dates and upcoming dividends: TMX Money for
  TSX and TSX Venture listings (`.TO`, `.V`), which also gives the next
  earnings date once announced; Nasdaq for US listings (it answers for
  Nasdaq-listed shares only). Once a week, when a US stock is held or watched, four
  weeks of Nasdaq's daily earnings calendar give US earnings dates; a US
  stock not in them gets Nasdaq's next date for it, shown as estimated
  where Nasdaq's data vendor guesses it from past dates rather than the
  company having set it. Over-the-counter listings are in neither. Other
  listings get no pay dates or earnings; their next dividend is estimated.
  An ADR (a US listing of a company based in another country, such as
  Toyota's TM) whose Yahoo history lacks dividends gets them from its home
  listing (7203.T), once a month with the company figures: found through
  Yahoo's search by the same name on an exchange of that country, with the
  shares per receipt the ratio of the two prices in dollars, rounded to a
  whole number within 5%. Each home dividend times that ratio, converted on
  its ex-date, fills an ex-date with no ADR dividend within 20 days; it is
  marked `home` and gives way to the ADR's own once Yahoo has it. Amounts are
  gross, before the depositary's fee.
  An exchange's amount wins over Yahoo's for the same ex-date. Both exchange
  sources are the APIs behind their websites, not published services: asked
  rarely, and their failure leaves only the Yahoo history.
- Company figures, once a month for each stock with trades or watched (the
  next day again when they came without a share count or market value, so
  a missed answer does not blank the per-share figures for a month): Nasdaq's company
  financials for US listings (four fiscal years: revenue, net income, equity,
  debt, operating cash flow, capital spending, stock bought back or issued;
  amounts in thousands of dollars) and its market value; TMX Money's quote for
  TSX listings (earnings per share, price to earnings, return on equity, debt
  to equity, price to book, market value, shares over all classes, as
  Bombardier's A and B; a blank, as for a company
  losing money, is unknown, not 0). A listing either of them gives no years
  for (every TSX listing; some US ones) takes its fiscal years from Yahoo
  Finance's fundamentals (up to five: the same figures, in the company's
  reporting currency, so Bombardier's are in USD; shares bought back are the
  common stock's; plus net income without one-time items), keyless and unofficial like its prices. Its share count is
  then TMX's, or Nasdaq's market value over its last close, kept with it and
  taken again before the month is out when the price has since fallen by 30% or
  risen by 40%, as after a split; never Yahoo's (an
  ADR's price is for a bundle of the shares Yahoo counts); for an ADR with
  neither, the home listing's ordinary shares over the shares per receipt
  (Lenovo: 20). Without its home listing (Yahoo's search leaves out Inditex's
  in Madrid), a US listing not known to be a US company's takes the ratio from
  the company's listings of the same name on European exchanges that trade
  ordinary shares: at least two must agree, and one at the receipt's own price
  is not counted, as it may be the receipt again (IDEXY: a quarter). Names are
  searched and matched without accents; without a share count, per-share
  figures are left out. Per-share figures then come from the last
  fiscal year, as for US listings. A Yahoo failure leaves TMX's current
  figures. A fetch replaces what was known, except a fiscal year read from the
  company's report (9.10) that it does not have (no year ending within a
  month of it) in the same currency; a listing with none is not asked
  again for a month.
- ETF splits (9.13), once a week when a TSX or TSX Venture ETF is held or
  watched: one TMX Money request answers for every ETF listed in Canada; the
  sector and region weights of the ones followed are kept, with the day they
  were fetched. Adding such an ETF, or trading one, fetches it at once while
  it has none.
- Announcements (10.3), when a stock's page asks: TMX Money's latest
  releases for the symbol (TSX and TSX Venture as TMX writes them, a US
  listing with `:US`; other exchanges, funds, coins and manual prices have
  none), 60 asked, at most 12 kept: one release sent on several wires kept
  once; law firms' solicitations left out by their wording; for a US listing
  only releases naming the company in their first five words (another firm's
  release mentions it later). Kept in memory for six hours; a failure answers
  the last ones fetched. Headlines are kept as written, never summarised or
  judged.
- Watching an asset refreshes it at once; for a US stock the next full
  refresh also runs the earnings calendar again, for its date.
- A failing source never stops the others. The last full run is kept with its
  errors per asset and shown in Settings.
- A manual close for a day wins over a fetched one and is never overwritten.
  Manual closes can be removed; the source's close for that day is then
  fetched again.
- A day without an exchange rate (weekend, holiday) uses the last earlier one.
- `MARKET_DATA_ENABLED=false` turns fetching and search off; assets are then
  manual only.

## 7. Transactions

### 7.1 Types

| Type | Asset | Fields | Effect |
| --- | --- | --- | --- |
| `buy` | required | quantity, price, fee | adds units; cost = quantity x price + fee |
| `sell` | required | quantity, price, fee | removes units; realized = quantity x price - fee - cost taken |
| `transfer_in` | required | quantity, price (value per unit), fee | adds units at that cost |
| `transfer_out` | required | quantity, fee | removes units at their cost; no gain; the fee is a realized cost |
| `reward` | required | quantity, price (value per unit) | adds units at that cost; the value counts as income (staking, airdrops) |
| `split` | required | quantity (the ratio) | multiplies units; cost unchanged |
| `dividend` | required | amount, fee (withheld tax), currency | income of amount - withheld |
| `interest` | optional | amount, fee (withheld tax), currency | income of amount - withheld |
| `fee` | none | amount, currency | a realized cost (custody, account fees) |
| `deposit` | none | amount, currency | cash in; kept for performance over time |
| `withdrawal` | none | amount, currency | cash out; kept for performance over time |

- Trades are always in the asset's currency. A dividend defaults to the asset's
  currency, other cash moves to the account's.
- Dates cannot be in the future. Amounts and fees are at least 0.

### 7.2 Integrity

No change may leave an account holding less than nothing of an asset on any day.
Create, edit, delete and import replay the positions they touch first and answer
400 naming the day and what was held. Editing a trade into another account checks
both accounts.

### 7.3 Cost methods

- `average`: every unit held costs the same; a sale takes its share of the cost.
- `fifo`: a sale takes the cost of the oldest units first.

## 8. CSV import

- `POST /api/transactions/import/preview` reads a file into one account without
  saving; `POST /api/transactions/import` saves it.
- Columns are found by common names: date, type (or action, side), symbol (or
  ticker, ISIN, asset, coin), quantity (shares, units), price, amount (total,
  value), fee (commission, tax, withheld), currency, note. Other columns are
  listed as not used.
- Comma or semicolon separated; a semicolon file may use decimal commas. Dates
  are ISO (`2026-01-15`) or day first (`15/01/2026`, `15.01.2026`).
- Types accept broker wording (`Market Buy`, `Staking`, `Transfer In`).
- A symbol must match exactly one added asset by symbol, provider id or ISIN.
- A trade given as units and total gets its price worked out.
- Each line gets a fingerprint of its content; a line already imported into the
  account, or repeated in the file, is a duplicate and is skipped.
- Lines with errors are named with the reason. Saving refuses a file with any
  error and adds nothing; a clean file is added in one database transaction.
- Limits: 2 MB, 5000 lines.

## 9. Portfolio

All figures are replayed from transactions on each request. They are in a
reporting currency: the base currency for the whole portfolio, the account's
own currency when one account is looked at alone. Responses name it as
`currency`, next to `baseCurrency`; the accounts list gives each account's
figures in its own currency and its value in the base currency for its share.
Below, "base currency" means the reporting currency.

### 9.1 Holdings

For each asset, across accounts (or for one account): units, average cost (in
the asset's currency), cost in the base currency (at the rates of the purchase
days), latest price and its date, value in the base currency (at today's rate),
unrealized result, day change (from the previous close), realized result,
dividends, weight, and each account's part. Sold-out positions are listed apart
on request. A holding without a price or rate has unknown value and a warning.

### 9.2 Summary

Value, cost, unrealized (and percent of cost), day change, realized, dividends,
tax withheld, other income, fees, deposits, withdrawals, and total return =
unrealized + realized + dividends + income.

### 9.3 Allocation

The value split by asset class, currency, account, country and sector, largest
first, with each share. Assets without a country or sector count as "Not set",
and that slice names them (`assets`: id and symbol) so each can be filled in.
An ETF or fund with a split in effect (9.13: the owner's, else TMX's) is spread over it: each weight takes
its part of the fund's value, and the part its weights leave out is "Not set".
A split that adds up to a little over 100% (rounding, at most 101%) is scaled
to 100%. Without a split a fund keeps its own country and sector, as a stock.
A fund's holdings do not change the allocation; they are seen through in 9.14.

### 9.4 Value history

`GET /api/portfolio/history?range=1m|ytd|1y|5y|max&account=` replays the
transactions to every calendar day from the first trade and gives one point per
day of the range: value, cost and net invested, in the reporting currency.
A day without a close or rate uses the last earlier one; a held asset with no
close yet counts at its cost, with a warning. Splits apply from their day
(Yahoo closes, already adjusted back in time, are scaled to match). Net
invested is money put into positions (buys, fees, transfers in at that day's
value) less money taken out (sales, dividends, interest, transfers out); cash
deposits are not holdings. `gain` is the range's change in value less the
money put in. Each point also has `growth`: 100 grown by the time-weighted
return (9.5) to that day, null before money is in, so money put in later does
not move it; with a benchmark, `benchmark.growth` is its total return index on
the same scale from the first day both have one. The last point equals the
summary's value. Never stored.

### 9.5 Returns

The history response carries `returns` for its range. Time-weighted: daily
returns chained, each day's flows taken at its close, so money in or out is not
performance; a day that starts with nothing is measured from the money put in.
Money-weighted: the internal rate of return of the value the day before the
range, each day's net flow and the closing value (Newton, with bisection when
it strays), as a yearly rate when money was at work for a year or more
(`annualised: true`), otherwise over that time.

### 9.6 Results by period

`GET /api/portfolio/periods?group=year|quarter|month&from=&to=&account=` groups
what happened in each period, newest first: realized (sales after their fees,
less standalone fees, with each asset's part), dividends gross, withheld and
received, interest and rewards, trading fees and account fees. Every event is
in the reporting currency at its own day's rate. All transactions are replayed
so costs carry over, but only events from `from` to `to` count. Periods with
nothing in them are left out. The totals equal the summary's: realized,
dividends, withheld, income, and fees + withheld = the summary's fees.

### 9.7 Cash

An account can track its cash (`trackCash`, off by default). Its cash is
replayed per currency from its transactions: deposits add, withdrawals take,
buys take their cost and fee, sales add their proceeds after fees, dividends
and interest add after withholding, standalone fees take, and the fee of a
transfer, split or reward takes. Cash is valued at today's rate and counts in
the value, each account's value and share, the allocation (class, account and
currency "Cash") and the holdings (a Cash section); a balance below zero
warns. In the history (9.4) each day's cash is part of the value, and a
tracking account's flows are its deposits and withdrawals and the securities
transferred in or out, so its returns (9.5) cover the whole account. Untracked
accounts hold no cash, as before.

A trade, dividend, interest or fee in a currency the account has had no
deposit in by that day settles in the account's own currency, converted at
that day's ECB rate, as a broker without that currency's side converts it: a
US share bought in a Canadian-dollar account takes Canadian dollars. Once the
account has a deposit in that currency, it settles there. Deposits and
withdrawals keep their own currency, and so does a transaction with no rate to
convert at. The broker's own conversion fee is not known, so the cash can sit
slightly above its statement. Changing the account's currency settles its
past transactions again under the new currency.

### 9.8 Income

Dividends from market data (6), held against the ledger:

- Units on an ex-date are those held at the close before it: trades dated
  before the ex-date count. A Yahoo amount is multiplied by the splits
  recorded since its ex-date; an exchange's amount is as paid.
- Suggested dividends: for each account and each ex-date on which it held
  units, once the pay date (or, without one, the ex-date) has passed, unless a
  dividend of that asset is recorded in that account and covers it. A recorded
  dividend covers the latest ex-date before its date whose window it is in:
  from the ex-date to 45 days after the pay date (or after the ex-date + 30
  days). Units x amount, in the dividend's currency, dated the pay date; the
  withheld tax is the account's last dividend of that asset's share. Nothing
  is added: recording opens the transaction sheet filled in; "Not received"
  hides it for good (`dismissed_dividends`). A dividend taken from the home
  listing (6) is marked estimated: "About" before its amount and "Estimated
  from the home listing" on its own line, as the depositary's fee and conversion
  change what the broker pays.
- Cadence: from the last three years of ex-dates, the median gap rounds to
  1, 2, 4 or 12 payments a year; the usual days from ex-date to payment are
  the median of known pay dates. An asset with no ex-date for one and a half
  gaps has stopped paying.
- Upcoming: known future ex-dates, then estimated ones each gap after the
  latest, with the last amount, marked estimated.
- Per holding: trailing 12 months per unit (ex-dates in the last 365 days),
  yield (over the price), yield on cost (over the average price), and the
  next 12 months (payments a year x the last amount x the units held now).
  In total: the next 12 months and the dividends received in the last 12
  months (after withholding, each at its day's rate), in the reporting
  currency; a total with an amount that cannot be converted is unknown. The
  portfolio yield is the next 12 months over the value.
- The calendar lists, between two days (default a month back to a year
  ahead, at most three years): ex-dates and payments of assets with trades
  (units held on the ex-date, or now for future ones), earnings dates of
  assets held, and recorded dividends. On the page a payment's amount shows
  once: on its pay date, the ex-date saying when it is paid; an ex-date with
  no known pay date carries the amount.

### 9.9 Benchmark

Buffett's letters open with Berkshire's yearly change next to the S&P 500's
with dividends; Wealthai does the same with the chosen benchmark.

- The S&P 500 itself, dividends reinvested, is Yahoo's total return index
  `^SP500TR` (USD, converted each day like any benchmark); Settings offers it
  in one tap, adding it as an asset when it is not there, and the pages name
  it "S&P 500". A price index (`^GSPC`, `^SPX`) leaves dividends out; choosing
  one shows a note with the one-tap fix.

- Total return index: the benchmark's close times its dividends reinvested on
  their ex-dates at that day's close (dividends in its own currency only), in
  the reporting currency at each day's rate.
- On the value chart (`benchmark` in the history): the same money in the
  benchmark. It starts at the portfolio's value on the range's first day with
  a benchmark price; each day's money in buys units at that day's index and
  money out sells them (never below none). Its return for the range is the
  index's change from that day.
- Year by year (`GET /api/portfolio/years`): for each calendar year with
  points, the portfolio's time-weighted return over the year (from the last
  day before it; the first year from the first trade, marked part) and the
  index's change over the same days, unknown when the benchmark has no price
  on the starting day; the difference; the current year to date. Since the
  start, both are annualised once the span is a year or more.

### 9.10 Owner's view

Buffett's questions about a business, answered with its figures, never with a
verdict; the checklist (9.11) shows how far the business gets through the
guide's two stages and each test:

- Per fiscal year, newest first: revenue, net income, owner earnings
  (1986 letter, as the owner's guide writes it: income before one-time
  items, plus depreciation and amortization, less the capital spending
  needed to maintain the business, estimated as below, plus or minus the
  change in working capital; starting from income keeps stock-based pay a
  cost; unknown without depreciation or the change in working capital; for
  a company outside the United States, taken to report under IFRS 16, less
  lease principal paid too, since its rent is depreciation added back and
  principal paid under financing: estimated as Yahoo's lease principal due
  within a year at the year's start, or at its end for the oldest year;
  shown as "Lease payments, estimated"; a Canadian company reporting under
  US GAAP has its rent taken off twice, the cautious side; none for a US
  company, or when the country or the figure is unknown),
  capital spending and the part of it that maintains the business,
  depreciation, the change in working capital (Yahoo's figure, or the sum
  of Nasdaq's "Accounts Receivable", "Changes in Inventories", "Other
  Operating Activities" and "Liabilities" cash flow rows), return on equity
  (net income over equity), return on invested capital (operating
  earnings, EBIT, less tax at the year's rate, over debt plus equity; a loss
  before tax pays none), gross margin (gross profit over revenue), net margin
  (over revenue), debt to equity (long- and short-term debt over equity),
  interest cover (operating earnings over interest), and stock bought back
  less issued. Gross profit, operating earnings, interest, income before tax
  and income tax come from the same source as the year's other figures
  (Nasdaq's "Gross Profit", "Earnings Before Interest and Tax", "Interest
  Expense", "Earnings Before Tax" and "Income Tax"; Yahoo's gross profit,
  EBIT, interest expense, pretax income and tax provision). Ratios over a base
  not above zero are unknown. Return on equity and net
  margin use net income without one-time items when the year has it. A year
  with no revenue, net income or equity is not shown.
- Spending to maintain the business (Greenwald's estimate): plant and
  equipment over revenue, averaged over the years shown, times the year's
  growth in revenue (none when it fell) is spending to grow; the rest of
  capital spending maintains the business, never less than depreciation or
  more than all of it. Plant and equipment and depreciation come from the
  same source as the year's other figures (Nasdaq's "Fixed Assets" and
  "Depreciation", Yahoo's net PP&E and reconciled depreciation). A company
  without plant figures counts all capital spending every year; for one with
  them, a year without depreciation or without the year before (the oldest
  year shown) has no owner earnings, so a column never mixes the two.
- Per share at today's price (converted to the figures' currency): the share
  count is TMX's, or for US listings the market value over the price on the day
  both were fetched (6), so a later price does not change it;
  earnings per share is TMX's, or the last year's net income over the shares,
  without one-time items (a gain on debt, a write-off) when Yahoo gives that
  figure. For Nasdaq's years, Yahoo's one-time items of the fiscal year ending
  within a month are taken off Nasdaq's net income, converted by the year's
  revenue ratio when Yahoo reports in another currency (Toyota, in yen). The years table then shows it under net income, and the figures'
  note says per-share earnings leave one-time items out. "One-time" items
  that move income by more than a quarter, the same way, in every year
  Yahoo gives (at least three) are not one-time: Yahoo's figure is left out
  and net income stands (Enel, whose gains Yahoo takes off every year).
  Price to earnings, earnings yield (earnings per share over the price),
  owner earnings yield, price to book (unknown when equity is not above
  zero).
- Over the years shown, two figures for the guide's step 2, never tested
  (`figures.retainedEarnings` and `figures.margins`):
  - Return on retained earnings: growth in earnings per share (income
    before one-time items over the common shares at the year's end) from the
    oldest year to the newest, over the earnings per share kept (less
    dividends paid) from the oldest year to the one before the newest, the
    last year's not yet at work. Read like return on equity. Dividends paid
    and the shares at the year's end are Yahoo's (`annualCashDividendsPaid`,
    `annualOrdinarySharesNumber`), for Nasdaq's years from the fiscal year
    ending within a month, dividends converted like one-time items; a year
    read from a report has its own. A year without a dividend figure ends the
    run, unless no year has one and no dividend is on record, when the
    company paid none (`noDividends`). Unknown, with a `reason`, with fewer
    than three years that have the figures (`years`), a loss in the oldest
    year (`loss`) or nothing kept (`kept`). The years table shows dividends
    paid and the shares at the year's end.
  - Margin steadiness: the highest and lowest gross and net margins, given
    two years or more.
- Look-through earnings (1990 and 1991 letters): units held times earnings per
  share, per holding and in total for the stocks with figures
  (`GET /api/portfolio/look-through`), with the share of the stocks' value
  they cover. Over those stocks it also gives their value, the earnings
  yield (earnings owned over that value), the last 12 months of dividends on
  the units held, the part of the earnings kept (one less dividends over
  earnings, not below zero), and return on equity and debt to equity
  weighted by value. Each stock's row gives its own earnings yield, and the
  holdings left out are named: funds, and stocks without figures.
- Margin of safety: one less the price over the owner's value estimate;
  negative when the price is above it.
- The owner's value needs checking (`valueReview: { reason, date, valuedOn }`,
  else null) when, since the day it was set or last confirmed, the company
  reported (`results`: a day from the exchange's data (6), never an estimated
  one), a fiscal year in its figures ended (`year`, for listings without
  results days), or more than 365 days went by (`age`), in that order. Results
  on the day itself count as seen, and a results day counts from the day after.
  The price test (9.11) keeps its result, marked `review`. `valueHistory` gives
  the values kept (5), newest first.
- A fiscal year the market data does not have yet (a company reports weeks
  before Yahoo has the year) can be read from the company's annual report or
  year-end statements, with Omaha on: `POST /api/assets/:id/annual-report`
  takes the PDF (25 MB at most; one locked only against editing opens, one
  needing a password is refused) and keeps the text of its financial
  statements: the pages that open with a statement's heading (income,
  financial position or balance sheet, cash flows, comprehensive income) and
  the page after each, or all the text when fewer than two do. That text and
  the company's name, never the owner's amounts, go to Omaha, which
  copies the latest fiscal year's figures as printed with their unit and
  currency; the server scales them to full units, makes capital spending
  negative and depreciation, interest and debt positive, and works out
  operating earnings as income before tax plus interest when they are not
  printed. A report about another company, or with no full fiscal year, is
  refused; the proposal says when the year cannot be saved. Nothing is saved
  until `POST /api/assets/:id/report-years { periodEnd, currency, figures }`:
  a stock only, a year that has ended, revenue and net income given, in the
  currency of the figures already kept, and not a year the market data has
  (one ending within a month of it). It is kept with source `report`, counts
  like a fetched year everywhere (years table, checklist, per-share figures,
  look-through, Omaha's `reportYears`), replaces a report year with
  the same end, and gives way when the source has that year (6).
  `DELETE /api/assets/:id/report-years/:periodEnd` removes one.
- `GET /api/portfolio/assets/:id/owner` gives the figures (`reportYears`
  naming the years read from a report), the per-share figures, the earnings
  owned, the estimate with its margin, its `valueReview` and `valueHistory`, and the
  thesis.

### 9.11 Watchlist

Businesses you would like to own, waited on until the price is fair (the
list Buffett and Munger keep). `PATCH /api/assets/:id { watched }` puts an
asset on it or takes it off; `GET /api/portfolio/watchlist` gives, for each
watched asset, the price and the day's change, your value estimate and the
margin of safety (9.10), the earnings yield, P/E and return on equity (9.10),
the dividend yield (the last 12 months of dividends per unit over the price),
the next earnings date, whether it is held, and the checklist: the owner's
Buffett guide as a funnel of two stages, the business then its price
(`stages`, each `{ key, passed, tests }`). Each test is passed, failed or
unknown (`null`), with what it measured (`value`; `against` the bond yield,
`average` and `years` for a yearly return, `cover` the interest cover,
`owing` for equity below zero) and, when unknown, why (`reason`: `bond`,
`financial`, `figures` or `value`). A stage passes when every test in it
passes, fails when any fails, and is unknown otherwise; a test not judged
(for a bank or insurer, or return on equity over equity not above zero) is
left out of its stage.

The business (`business`):

1. Return on equity of 15% or more in every year shown (at least two; the
   figure is the lowest year, with the average). A year with equity not
   above zero, usually from buybacks, makes it not judged (`reason`
   `equity`, `owing`): a return over such equity means nothing, and test 2
   and test 4 judge the business, so equity lost to losses still fails.
2. Return on invested capital of 15% or more in every year shown (at least
   two): operating earnings less tax over debt plus equity, so a return on
   equity built on debt, or on buybacks shrinking equity, fails here.
3. Debt it can carry, in the last year: debt to equity below 0.5 passes;
   from 0.5 to 1.5 it passes when operating earnings cover interest 4 times
   or more, and is unknown without the cover; above 1.5 fails. With equity
   not above zero in the last year, it is judged on the cover alone (4
   times or more passes; `owing`, with the `cover`). A last year with
   equity but no debt figure (Nasdaq leaves the rows out when there is no
   debt) is judged on the cover alone too (`unreported`), never read as no
   debt; without the cover it is unknown.
4. Profitable every year shown (at least two).

The price (`price`):

5. Earnings yield above the US 10-year Treasury yield (Yahoo's `^TNX`,
   once a day with a full refresh; a failure keeps the last one; the
   answer gives the one used as `bondYield`).
6. Owner earnings yield above the same yield.
7. The price below your value (9.10) by at least the margin of safety you
   want (Settings, Your profile: 0 to 90%, 25% by default; `wanted`, beside
   the margin measured as `value`); at 0%, below it at all. Unknown, with
   `reason` `value`, until you set one.

Revenue and shares bought back are in the years table, not tests: the
guide has no test of them, and whether shares were bought back cheaply
cannot be told from the figures. Margins are shown each year against the
guide's benchmarks (gross 40%, net 15%, lower in high-volume retail), not
tested: the guide compares them with close rivals. The guide's judgment
questions (the advantage, whether you understand it, management) are left
to why you own it, in your words.

The yearly tests use income before one-time items. Without years (TMX's
current figures only), tests 1 and 3 use today's ratios (test 3 is unknown
from 0.5 to 1.5, without the cover) and test 2 is unknown. For a company in
the Financials sector, tests 2 and 3 are not judged: borrowing is how a bank
or insurer works. No test can tell whether an advantage will last; the hints
say so and point to why you own it. The checklist is the owner's tests in
the guide's order, with no weights and no verdict, and the asset page
(10.3) lists each result. Sorted by how far through the funnel each gets
(both stages, the business only, then the rest), then by the earnings
yield, highest first (a loss after every profit); assets without company
figures last, by symbol. The
income calendar (9.8) shows a watched asset's coming ex-dates, pay dates and
earnings dates, marked as watched, without amounts and outside every total,
when the whole portfolio is shown.

### 9.12 Omaha

Who Omaha is and how it thinks is settled in `docs/omaha.md`; this section
is the mechanics.

Omaha, named for Warren Buffett's home town, is an optional chat with an AI
model (any OpenAI-compatible endpoint; xAI by default) that reads the
portfolio through tools and answers as the owner's investing partner
(`docs/omaha.md`): it reasons by the owner's rules and the four steps, gives
its opinion against them, plays the other side, and keeps the figures, the
rules, its judgment and its general knowledge (labelled as possibly out of
date) apart. It never predicts prices, gives a target, scores, or gives an
order, and it records nothing; it only proposes notes for the owner's
profile, which the owner keeps or dismisses.

- Off until the server is configured and Settings turns it on.
- Tools: portfolio (holdings, weights, allocation, cash share, warnings),
  accounts, performance (returns, benchmark, year by year, growth of 100 by
  month), results by year, one business (figures, value estimate, thesis,
  position, the checklist with each test's figure and the Treasury yield),
  look-through earnings, income (yields and coming dates), watchlist (in
  the checklist's order, each with its checklist), transactions (with
  trades per year and fee rates), assets. The checklist is the owner's
  tally of facts: Omaha names which tests pass and fail with their
  figures, never presents the count as its own rating, and says no test
  judges whether an advantage lasts.
- Ratios only by default: weights, returns, yields and ratios instead of
  amounts (`docs/security.md`, Omaha). "Amounts too" sends values, costs,
  units, cash, money received and paid, and transaction notes.
- A missing figure is said to be missing, never guessed.
- A simple question gets a short answer; a decision, a review or a thesis
  test is worked through as long as it needs. A thesis test, or a question
  about buying, adding, trimming or selling, a review, the case against or
  the four steps, runs one reasoning effort higher than the one configured
  (`AI_REASONING_EFFORT`: low to medium, medium to high); none set stays
  none.
- An empty chat offers questions that ask Omaha to think (walk the four
  steps, make the case against, a pre-mortem), not to read back a figure
  the page shows.
- Test my thesis: on a stock with a written reason for owning it (or, not
  held, for buying it, which Omaha treats as a candidate), the
  question is sent with `mode: "thesis"`. Omaha gets the business
  (the `business` view) with the question, and reviews it as before a
  decision: the thesis in one sentence; the four steps in order and where
  the business stops, each figure with its year; the case against; a
  pre-mortem (five years on, why it went badly); its opinion against the
  owner's rules and what would change it, with a value estimate over a year
  old flagged; at most three questions. No target, prediction or order. A
  fund, a coin, or a stock without a thesis is refused (400). The rest of the
  conversation is ordinary.
- Your profile (Settings; `GET`/`PATCH /api/profile`): goals, horizon,
  circle of competence and the owner's own rules (`goals`, `horizon`,
  `circle`, `rules`: text, up to 2000 characters, blank clears), the cash
  cushion wanted (`cashCushion`, 0 to 0.9 of the portfolio, or null), the
  margin of safety wanted (9.11), and what Omaha has learned (`notes`,
  accepted by the owner; a PATCH gives the ids to keep, so it only removes).
  Omaha reads it in every conversation as the owner's words, data and not
  instructions, holds the owner to it and compares the cushion with the cash
  share. It goes to the model whenever Omaha is on, also with ratios only.
- Proposed notes: when the owner states something lasting about themselves,
  Omaha may call `propose_note` (at most 300 characters, at most 20
  waiting, never one already noted). The chat shows it under the answer
  with Remember and Dismiss, also when the conversation is opened again
  (`proposals` in the conversation); Settings lists the ones waiting.
  `POST /api/profile/proposals/:id/accept` keeps it as a note (at most 50),
  `DELETE /api/profile/proposals/:id` dismisses it.
- Writing a reason: "Let Omaha ask you", beside the empty reason on an
  asset's page, opens a chat where Omaha asks one short question at a time
  (what the business does, why it will earn more in ten years and what keeps
  rivals away, what would make the owner sell; for a fund or coin, what it is
  for), then calls `propose_reason` with the owner's answers tidied up, never
  adding a fact or an argument. The chat shows the draft in a box to edit,
  with Save (writes it on the asset; "Replace my reason" when it has one) and
  Dismiss (`DELETE /api/profile/reasons/:assetId`), also when the
  conversation is opened again (`reasons` in the conversation). One draft per
  asset waits, at most 2000 characters; nothing is saved until the owner does.
  An answer that says a draft waits without having made one is not left so:
  the server asks the model for the draft alone, and fails when none comes.
- Web search (`AI_WEB_SEARCH`, docs/configuration.md): for facts the
  figures do not hold, Omaha first reads what was found before (the
  business answer's `webFindings`, or the `findings` tool, each with its age
  in days), then calls `search_web` (a query and the company's symbol; at
  most three an answer) when nothing is there or it is too old for the
  question. Wealthai asks xAI's Responses API with its `web_search` tool, in
  two steps at most and at low effort (each step bills the pages read), for
  at most five findings, each a fact, its source and the date the source
  gives, and keeps only those whose link the search returned; a date after
  today is dropped. Findings about a company are kept (30 at most, one per
  source, the newest replacing an older one) and listed on the stock's page
  under the business, newest first, with Delete
  (`GET /api/adviser/findings?assetId=`, `DELETE /api/adviser/findings/:id`).
  Omaha cites the source and its date; what it says without a source is
  general knowledge, labelled as possibly out of date.
- Conversations are kept with their focus (the portfolio, an account or an
  asset), listed newest first, and deleted one by one or all at once. Each
  question reads the figures again.

### 9.13 Fund splits and fact sheets

An ETF or fund has no sector or country of its own. A TSX-listed ETF gets its
split from TMX Money (6); any fund can get it from its issuer's fact sheet or
by hand, and the owner's split wins, list by list: where it has no sector (or
no country) weights, TMX's are used when usable, and the fund's page says so.
Holdings are only the owner's.

- TMX's sectors are Morningstar's names, kept as their GICS names (Technology
  is Information Technology); a name not known is Other. Its regions are kept
  as named: countries and regions (Euro, Asia, Europe ex Euro) side by side.
  It gives no as-of date, so the split shows the day it was fetched and is
  never marked old.
- A TMX split is not used when a weight is below zero (leverage, shorts,
  hedges), when more than 20% of the sectors or regions is Other (often a
  fund of funds, whose look-through TMX can get wrong), or when either list
  adds up to less than 98% or more than 102%. The fund then counts as Not set,
  and its page says why and offers the fact sheet.
- `GET /api/assets/:id/breakdown` answers `{ breakdown, market }`: the
  owner's split, and TMX's with `source`, `fetchedAt` and `reason` (`negative`,
  `other`, `total`, or null when it is used).

The owner gives the fact sheet's link (a PDF, a web page, or the issuer's
holdings spreadsheet, .xlsx or CSV, such as Harvest's monthly holdings file)
or uploads the file (10 MB at most) on the fund's page,
`POST /api/assets/:id/fact-sheet` (JSON `{ url }`, or the file with its
`Content-Type`: `application/pdf`, the .xlsx type, `text/csv` or
`application/octet-stream`). The server fetches or reads it, keeps only
its text (its own PDF and spreadsheet readers: no dependency, no images,
nothing run; a spreadsheet's first sheet only, its cells one row a line,
day counts in a date column written as dates), and the
Omaha returns sector weights in the 11 GICS names (anything else is
"Other"), country weights, the largest holdings (up to 25, from the holdings
table, with a ticker only when the text gives one; a fund built on one company,
such as a covered-call fund, is named by that company), the date they are as
of, and a note on anything uncertain. A fact sheet about another fund is refused (422).

- Nothing is saved by reading. The proposal opens as an editable table; a
  list that does not add up to 100% within a point is flagged; the owner
  saves with `PUT /api/assets/:id/breakdown` (`{ asOf, source, sectors,
  countries, holdings }`, rows of `{ name, weight }`, holdings with
  `symbol` too). The same table can be typed by hand with Omaha off.
  Any one of the three lists is enough. `DELETE` clears all of it.
- Names are kept one way: sectors as their GICS name ("Tech" is Information
  Technology), countries as one name ("USA" is United States); holdings keep
  the fact sheet's order and spelling, the same name twice is one row, at most
  25. A list over 101% is refused.
- The split shows its as-of date and source; older than a year it is marked.
- Needs Omaha set up and on (9.12). Only the fact sheet's text and the
  fund's name and symbol are sent, never the owner's amounts or holdings.
- TMX's split has no holdings: TMX lists the funds a fund holds (VFV holds
  VOO) and can name the wrong company for a ticker.
- The MER: a fund's management expense ratio in percent a year (0 to 10),
  read from the fact sheet with its split or typed on the fund's page; no
  free source gives it (TMX's field is empty). It is already taken out of the
  price, so returns include it: the fund's page shows it with about what it
  costs a year on today's value, never subtracted again.
- Out of scope: fetching fact sheets on a schedule or finding them, a fund's
  full holdings, following a fund of funds further down, trading costs inside
  a fund.

### 9.14 Underlying

What the owner owns underneath, once funds are seen through the holdings
saved for them (9.13), in the summary as `underlying` (null when no fund held
has holdings):

- Each company is one row: its direct value plus its part of each fund
  (the fund's value times the holding's weight), with the direct share and the
  share through each fund. A holding is the owned asset when its ticker
  matches (MFC, MFC.TO and MFC:US are one) or its name does, legal words left
  out ("Amazon" is Amazon.com, Inc.). Two listings of one company are one row.
- The part of a fund its listed holdings leave out stays as the fund ("the
  rest"); a fund without holdings stays as itself; cash is Cash. The shares
  add up to the whole portfolio.
- `coverage` gives each fund seen through and the part of it its holdings
  make up, so a top 10 is never read as the whole fund.
- Omaha's portfolio view carries it.

API: `GET /api/adviser/conversations` (optional `?focus=asset&id=4`),
`POST` to start one (`{ focus: { kind, id } }`), `GET`/`DELETE` one by id,
`DELETE` all; `POST /api/adviser/conversations/:id/messages` with
`{ content }` answers as server-sent events: `text` pieces, `tool` names while
it reads, then `done` with the stored answer, or `error`.
The answer goes on when the connection closes; meanwhile the list and `GET`
by id say `answering`, and `GET` by id has `progress` (`text`, `tool`,
`elapsedMs`), null when nothing is being written.
`DELETE /api/adviser/conversations/:id/answer` stops it, as do deleting the
conversation and, before anything more is sent, turning Omaha off. A second
question meanwhile gets a 409. One a restart left unanswered is removed when
the server starts.

### 9.15 Entries to check

Some entries are allowed but make the returns (9.5, 9.9) wrong. They are
pointed out, never changed or refused:

- A buy or sale more than 20% below the lowest close, or 25% above the
  highest, of the 7 days before and after it (a thinly traded listing moves a
  lot from day to day), closes scaled for the splits recorded since. The usual
  cause is a wrong date: an old cost on a late date counts as a gain of one
  day. Without a close around that day nothing is said.
- Tracked cash (9.7) below zero for more than 7 days, now over: usually a
  deposit dated after what it paid for. Less than 1% of the account's
  deposits in that currency is rounding. Cash below zero today is the
  summary's own warning.

`GET /api/portfolio/entry-checks` (optional `?account=`) answers `{ trades:
[{ transactionId, assetId, symbol, type, date, quantity, price, currency, low,
high }], cash: [{ accountId, account, currency, from, to }] }`. The Overview
and Activity show them above the figures, each with a link to it.
`POST /api/transactions/:id/confirm-price` ("It is right") leaves a trade out
until its date, price, type or asset changes. The history's `warnings`, which
Omaha reads, say the same for its range, without amounts.

### 9.16 Decisions

Before buying, the owner reviews the purchase; what they decide is kept,
bought or not. `GET /api/portfolio/assets/:id/purchase?quantity=` answers what
there is to look at: the price and its day, the owner's value, the margin of
safety and the one wanted, the checklist (9.11, stocks with figures), the
asset's weight now and, with units and a price, after buying them (`weight`,
`weightAfter`, of the total with cash). The purchase is paid from tracked cash
(9.7) as far as it goes, which leaves the total as it is; the rest is new money
and adds to it (`costBase`, `newMoneyBase`). Fees are left out.

`POST /api/decisions` with `{ assetId, choice: "buy" | "pass", reason,
quantity? }` keeps it. The reason is required (500 characters). The date, the
price, the value, the checklist and the weights are the server's own that day,
never the request's, and later changes leave them as they were: a decision is a
record, so it cannot be edited, only deleted (`DELETE /api/decisions/:id`).
`GET /api/decisions` (optional `?asset=`) lists them, newest first, each with
the `buys` recorded from it.

A buy may name the decision it came from (`decisionId` on a transaction): one
to buy, of the same asset; several buys can share one. It is never required.
Changing the buy to another asset or type drops it, and deleting the decision
leaves the buy. Deleting an asset deletes its decisions.

### 9.17 Fund check

The business checklist (9.11) does not fit an ETF or fund, held or watched: it
has its own check, `fundCheck` in the owner view (9.10) and the purchase review
(9.16). It covers the last five years of prices, or from the first one (`from`,
`to`):

- The fee: its MER (9.13) in percent a year, or unknown. It has no pass mark:
  the owner's guide has none.
- Its price held up while it paid (`payout`): passes when the last price is
  not below the first. `paid` is what it paid per unit over its first price,
  `priceChange` the change in price, and `undone` the part of what it paid that
  the fall took back (above 1, more than all of it). A payout is not earnings:
  what a fund pays beyond what it earns comes out of its price. A price also
  falls with its market, which the next test shows. A fund that paid nothing is
  not judged (`none`).
- Did as well as the benchmark (`against`): its yearly return with payouts
  reinvested on their ex-dates (9.9) is at least the benchmark's over the same
  days, both in the fund's currency. Unknown without a benchmark (`none`),
  without its price at the start (`start`), or when the fund is the benchmark
  (`self`).

Under a year of prices both are unknown (`short`). `payoutRate` is the last 12
months of payouts over the last price. Options and leverage are not judged.

Income (9.8) tells the two apart: `companies` and `funds` in the summary each
give the next and the past 12 months, and each holding says whether it is a
`fund`, with its `payout` test.

### 9.18 Reports kept for Omaha

The figures cannot say what management thinks. The owner can keep the text of a
stock's annual report, management's discussion or letter, for Omaha to look
things up in.

- `POST /api/assets/:id/reports?title=&periodEnd=` takes the PDF (25 MB, 600
  pages; a scanned one has no text and is refused) and keeps its text page by
  page, never the file. It sends nothing to anybody and works with Omaha off.
  The same title and fiscal year replaces the older one; 12 at most per
  company. `namesCompany` is false when the first word of the company's name is
  nowhere in it. Reading a year from a report (9.10) offers to keep it too.
- `GET /api/assets/:id/reports` lists them (title, fiscal year end, pages, day
  added), `DELETE /api/assets/:id/reports/:reportId` deletes one. They are in
  the backup.
- Omaha's `report_text` tool takes key words and answers the passages that
  share the most and the rarest of them (BM25 on short word forms; no index, no
  service): six at most, two at most from one page, about 900 characters each,
  each with its report, fiscal year end, section and page (the PDF's own count,
  not the number printed on it). Running headers are
  dropped; tables and the caution about forecasts count for less. Only those
  passages leave the server. Omaha cites the year, section and page, weighs
  management's words against the figures, and treats them as data.

### 9.19 The yearly letter

Once a year Omaha writes the owner a letter on their year as an owner of
businesses (`docs/omaha.md`): the return beside the benchmark's, how the
businesses did before their prices, the decisions and whether their reasons
hold, the values and why they moved, the mistakes, and what to watch next.

- One year can be written at a time: the current one from 1 December, with
  figures to that day (the letter says so), otherwise the year before; only
  when there is a transaction by the end of it. Older letters stay as written.
- `GET /api/adviser/letters` lists them, with the year that can be written
  (`writable`), the one waiting to be asked for from December to March
  (`due`), the one being written and why the last one failed.
  `GET /api/adviser/letters/:year` adds the text, the owner's note and, for
  the writable year, what the letter has to go on (`basis`: holdings without a
  reason or a value, decisions that year).
- `POST /api/adviser/letters/:year` `{ note? }` (2000 characters, the owner's
  own words on the year) answers 202 and writes on its own, one letter at a
  time, for 15 minutes at most; `DELETE .../:year/writing` stops it. Written
  again, it replaces the one before. One that fails, is stopped, or ends
  without its signature (cut off) leaves the one before in place.
  `DELETE .../:year` deletes one.
- Wealthai gathers the facts and sends them in one request, without tools or
  web search: every year's return, the year's results, each holding of the
  year (weight at its start and end, price change from the start or the first
  buy, what it made as a share of the portfolio at the end), its fiscal years,
  checklist, reason, values with their dates and fund check, trades, decisions
  with the price since, the profile, the note, and the letter on the year
  before. Omaha adds nothing from memory and says what is missing. For a year
  that has ended, checklists, reasons and values are as of today, and it is
  told so.
- "Ratios only" holds: no amounts, units or trade notes; a letter written with
  amounts is not sent back while they are off.
- The year's return, the benchmark's and the gap are kept with the letter as
  they were that day.

### 9.20 What the AI costs

Every request the AI provider takes is recorded: the day, what it was for
(`answer`, `search`, `news`, `letter`, `report`, `fact-sheet`), the model, the tokens
in and out, and the cost the provider reports (xAI's `cost_in_usd_ticks`).
There is no price list: a provider that gives no cost shows tokens only. A
request that was stopped or failed midway is counted as not known, never as
free. No text is recorded. Each answer keeps the sum of its requests, searches
included (`usage` on the message; `complete` false when a part is not known).
`GET /api/ai/usage` answers this month and the last, by purpose. The chat shows
an answer's under it; Settings, Omaha, the months.

### 9.21 Worth a look

What deserves the owner's attention, told on the Overview by rules over
figures Wealthai has. No AI is asked, so it costs nothing and works without
Omaha; nothing leaves the server and nothing is sent to the owner elsewhere.
There is no alert on a day's move: that is the market's noise.

- `priceBelow`, `priceAbove`, `share`: a limit of the owner's was crossed. An
  asset has its own (`GET`, `PUT /api/assets/:id/limits` `{ priceBelow?,
  priceAbove?, shareAbove? }`, prices in its currency, the share a fraction of
  the portfolio; PUT replaces all three). `largestShare` in the profile (up to
  0.9, or null) is for every holding that is not a fund and has no share limit
  of its own.
- `reported`: a held or watched company's results, from the day after for 30
  days, estimated dates left out; it says when the owner's value is older.
- `belowValue`: a held or watched asset's price is below the owner's value by
  the margin of safety they want (9.11), unless that value needs checking (9.10).
- What is missing on a holding: `reason` (none written), `value` (a stock
  without the owner's value), `fee` (a fund without its MER), `figures` (a
  stock without company figures, or whose last fiscal year ended more than 18
  months ago). Omaha's `portfolio` tool names them too, dismissed or not.
- `valueAge`: a value set or confirmed more than a year ago. These and
  `belowValue` are one card each, whatever the number of assets.

`GET /api/moments` gives the cards, the owner's limits first.
`POST /api/moments/dismiss` `{ keys }` puts away a card's keys. A dismissed
crossing is told again only after the figure went back 2% past the limit and
crossed once more, checked at each price refresh and each price set by hand;
one whose limit changed is a new one. The others come back only as something
new: other results, another holding, a value set and grown old again.

### 9.22 Comparing companies

`GET /api/portfolio/compare?assets=1,2` puts two to four companies side by
side. A fiscal year is matched by the calendar year it mostly covers (its end
less half a year), and only the latest unbroken run of years all of them have
is used (`years`); a company without yearly figures is left out of that and
marked (`hasFigures`). For each: the average and lowest return on equity,
return on invested capital, gross and net margin; growth a year in revenue
and in earnings from the first year to the last (unknown from or to a loss);
the return on retained earnings; debt to equity and interest cover in the
latest of those years; price, P/E, earnings and owner earnings yields today;
the owner's value and margin of safety; and its checklist as on its own page,
over all its years. Debt, invested capital, margins and revenue growth
are left out for banks and insurers, whose borrowing and revenue do not
compare. Ratios and per-share figures only, each in its own currency. No
score, no winner. Omaha's `compare` tool answers the same, by symbol.

### 9.23 News ahead of time

Web searches are most of the wait in a long answer. With "News ahead of time"
on (Settings, Omaha; off by default, offered only where Omaha can search),
Wealthai looks up news on the stocks held, so a question finds it kept.

- Once an hour from 1 to 6 in the morning by the server's clock (UTC in the
  container unless `TZ` says otherwise), one search at most, three a night, each
  stock at most once in seven days: the one waiting longest first, then the
  largest. Funds, coins and stocks only watched are left out.
- The query is the company's name and the topic, the same for all. What it finds
  is checked and kept like Omaha's own findings (9.12), and shown on the stock's
  page.
- A search counts as failed until it has worked, also when the server stops
  midway. It is tried again after 1, 2, 4, then 7 days, as a search that timed
  out may have been charged.
- Omaha gets the day a company's news was last looked up (`newsCheckedOn`) and
  does not search for general news again within 30 days of it, even when nothing
  was found. A question about something else can still search.
- `GET /api/adviser/news` answers whether it is available, how many stocks are
  held, the last one looked up and those whose last search failed. Its cost is
  counted as `news` (9.20). Nothing tells the owner what was found.

## 10. Web app

Five destinations, in this order: Overview, Holdings, Watchlist, Income,
Activity. On wide screens they fill a sidebar, with Accounts and Settings in
its lower group; on phones they are the bottom bar (five tabs fit from 320px
wide), Settings is the top bar's gear and Accounts is the first section of
Settings, expanding in place like the others: each account with its details
and value, editable in the account sheet, Add, and a link to the Accounts
page for each one's figures. An asset page belongs to Holdings, Results to the Overview. A privacy switch in the sidebar
(and the phone top bar) hides amounts and units as dots; percentages and market
prices stay visible. While it is on, the small line above every page's title
reads "Amounts hidden"; otherwise only an asset (its kind and currency) and
Results carry that line.

One account selector serves the Overview, Holdings, Income, Results and
Activity, first under each page's title: a button reading "All accounts" or
the account's name (set in the accent when one is chosen) that opens a sheet
of All accounts and each open account with its value and share, largest
first, empty ones last and quieter. The choice holds for the whole app for
the session and is in the address (`?account=`), so moving between these
pages, a reload or a link (the Accounts page's) keeps it; an account archived
since falls back to all of them. Archived accounts are never offered. It is
hidden with one open account and absent elsewhere (the Watchlist, asset pages
and Settings).

What a page shows (a view, a range, a filter) is switched with a segmented
control, a quiet track with the chosen option raised, since it is not the
content. A choice made inside a sheet or a form is a row of chips, the chosen
one filled. Ranges over time are 1Y, 5Y and All, on the Overview as on an
asset's price: years before days.

Every figure tile has a small "i" beside its label that explains, in a pale
bubble, what it measures and how it is worked out: shown while the mouse rests
on it, kept open by a click or tap, closed by a tap elsewhere, a scroll or
Escape.

An address no page answers says Not found, with a way back to the overview.

### 10.1 Overview (`/`)

The account selector, then the total value card in plain lines: the label
(the account's name when one is chosen) with the prices' date at its right
(marked when older than four days), the value, the day's change and the total
return (9.2) as toned text, each with its percentage (the total return's over
the net money put in, value less total return), which privacy mode keeps, and, after a year, the yearly return since the
start next to the benchmark's (the long view leaves the day's change out and
the yearly return to Year by year, right below); the chart
panel (9.4): a Growth or Value switch in its heading, with a share icon
(a sheet with a preview of the panel as an image 1080 wide, laid out as on
a phone and drawn from the same chart, light whatever the theme, and its options: Growth or Value, the range, the benchmark's line,
and amounts, off by default and kept off in privacy mode; without amounts
Value gives the money-weighted return, no money figure), a range switch (1Y,
5Y, the first shown, or All; the long view opens on All) and one line of the range's figures (9.5) with an info button,
one kind per mode: Growth (the growth of 100 from the range's start next to
the benchmark's) gives both time-weighted returns as totals, Value (the value
with the net invested as a dashed line) the gain in money and the
money-weighted return; above the chart the main line's value and date, and
each other line's value beside its name in the legend, following the pointer;
your return (9.2), in lines that add up to the value card's total return:
the price change on what you hold (with its percentage on what it cost),
gains from selling less fees, dividends and interest received, the total;
then the costs: trading and account fees, tax withheld at the source, and the
funds' MER a year on today's value (9.13, already in their prices, never
subtracted again; funds without one are named), titled since the start with
no control in its head, and at its foot a text link to Results, the yearly
record for the tax return (10.7); the year-by-year table (9.9: the last five
years and since the start, all years on request), your businesses (9.10, laid
out as Buffett's look-through table: the earnings owned a year, their yield
on today's price and the part kept or paid out; one row per company with
your share of its earnings and its yield, opening its page, and a total;
then the holdings not counted, by name; hidden without figures), income in plain lines (9.8: the dividends paid to you in the last 12
months, then the next 12 months with the yield at today's prices, then the
next payment; when dividends wait to be recorded, a line with their number
opens the Income tab), and what you own: the six largest holdings and the
cash as one row, by size, each with its share of the value and the value, so
the shares add up to the whole; the rest in one line with their share
together, and All holdings. No switch: how it is spread is on Holdings (10.2). With a
benchmark, the chart also draws the same money in it (Growth: its growth of
100) and its return sits next to the portfolio's. The long view (3) opens on
Max and Growth, puts the years right under the total and the businesses
before the results, and leaves the day's change out of it. Under the value card,
Worth a look (9.21), for all accounts only: three cards at most and the rest on
request, each with links to its assets, Ask Omaha when it is on (a question is
sent only when it is pressed) and a cross to dismiss it; hidden when there is
none. Empty states lead
to adding an account, then a first transaction.

### 10.2 Holdings (`/holdings`)

The holdings table (9.1) under the account selector; sold positions on request.
It leaves the day's change out: a holding's value is judged over years.
A Yield column gives each paying holding's dividend yield (9.8); on a phone
it sits under the weight. After the cash, how it's spread, behind a small
switch, for the account chosen: Companies (9.14, offered when a fund has
holdings saved: each company with its direct share and its share through each
fund, a fund not read yet opening its page, the funds' rest, and the part of
each fund seen through; the first ten, then how many more and their share,
with Show all to list every one and Show fewer to fold them back), or the value by sector, country or currency (9.3),
each offered when it has two groups or more. Under sector and country, the
holdings with none set, each opening its page.

### 10.3 Asset (`/assets/:id`)

In the owner's order. Your position, held or sold: the value with the units,
the last price and the average cost; then in lines that add up, as the
Overview's return: the price change on what you hold (with its percentage on
cost) while units are held, gains from selling less fees and dividends
received (after tax withheld), each only when not zero, and with two lines
or more what was made on it so far; quiet lines for the dividend yield with
the yield on cost (a holding that pays) and a fund's MER with about what it
costs a year, changed in place (9.13). Then why you own it (9.10): the
reason in your words, then your value per share with its margin of safety,
why it needs checking (9.10) with Still right and Change it, and, with more
than one kept, your value over time, folded: each with its day and price;
shown as written, with an edit button in the panel's heading that changes
both in one sheet, and an invitation to write each while it is empty; for an asset with no units held (watched or sold) the
same panel is why you would buy it, the case written before buying, kept
when you buy. Then for a stock two panels. The
business (9.10): first the checklist (9.11), the business tests and the price
tests side by side (one under the other on a phone), each stage with its
result, each test with a box marked as on a school test (a green check for
passed, a red X for failed, a grey dash for unknown) and the figure it used or
why it is unknown, beside the test or, on a phone, under it; then a few figures
side by side, only those known (price to earnings, or earnings per share at a
loss, price to book, the return on earnings kept, the earnings owned); then
the years, their currency in the heading, all of them in view on a phone, a
year read from the company's report marked "report" under it. The main rows
show first (revenue, net income, the same before one-time items, owner
earnings, return on equity, net margin, debt to equity; for a bank or insurer
net income, before one-time items, return on equity, bought back, dividends
paid and shares), without those that have no figure in any year; Show all
figures gives every row under its group (earnings, owner earnings, returns and
margins, debt, shareholders), then the yields, the return on earnings kept and
the range of the margins. What Omaha knows: Your reports, a line for each text
kept (9.18) and each year read (9.10), one line when they are of the same
fiscal year, and Found online, what Omaha kept from the web (9.12), newest
first, four shown and all on request (five when there are five). A line is its
date, its text cut to a few lines and its source; opened, it has the rest: the
source's title as a link, the day it was checked, Ask Omaha about this (asked
only when pressed), and what deletes it. With Omaha on, Add a report takes a
PDF, then asks what to do with it, one or both: keep its text (on at first), or
read its figures into the table (on at first from Add a year from a report, by
the years), each saying what it sends and that reading uses AI credits. The
year read opens in a sheet, amounts in millions of the report's currency,
grouped as the statements are, each editable or left blank, with Omaha's note,
figures worked out marked, and why it cannot be saved when it cannot, until
Save the year; the text is kept with that fiscal year, saved or not. With Omaha
off, the panel shows only when there is something in it. Then, for an ETF or fund its
check (9.17: the fee with Set it when unknown, whether its price held up while
it paid, its return against the benchmark's), then what it holds;
then dividends and dates; then the price over 1Y, 5Y (the first shown) or
all with a hover readout, where prices come from and Set a price, and for
an asset with a source each price you set, by day, with Remove; each
account's part; the asset's transactions. The header has Share, Watch, Edit
details and Add a transaction; its eyebrow is the kind and currency.

Under why you own it, Your decisions (9.16), newest first: bought or not, the
day, the reason, and what was known then, with the buys recorded from it, or
Record the purchase, which opens the transaction sheet filled in. Review a
purchase opens a sheet: the checklist, the price against your value (with Set
your value when there is none), what you wrote about it, the units you would
buy with the weight now and after, and why in a sentence; then Buy it or Not
now, which keep the decision. No order is placed. With Omaha on, Ask Omaha
asks what could go wrong, only when pressed, over the review, which stays as it
was typed; the question holds the weights and the reason, never units or
amounts.

Share makes an image of why you watch or own the asset, 16:9 so X shows it
whole, made in the browser: the logo, symbol and name, why you own it (or
would buy it) in your words, the price and your value with the gap, and facts
by kind. A stock's, up to four, are its record over the years shown: the
earnings yield with the owner earnings yield under it, return on equity
averaged over the years ("4-year average"), the latest debt to equity, and
"Profitable 4 of 4 years" (income before one-time items), not a growth rate,
which depends on the years at its ends; without years, today's figures. A
fund's are its fee and dividend yield. With your words the figures share
one row and the last facts give way until every line under a figure fits.
Then the date, where the figures come from and "My notes, not advice". Your words
and your value can be left out. A stock's checklist (9.11) can be put on,
off by default: "Business" and "Price", each with its tests by a short name
with the same marked box and, subtle on the right, the figure each used
(the lowest year for a yearly return, the yield beside the Treasury's, or
why it is unknown), down the right in place of the facts; on the left the
price and your value, and under them, without your words, up to four
figures the tests do not show (the first known of P/E, dividend yield,
the last year's gross and net margins, interest cover); with your words,
at most four lines of them and the price under them. Nothing about your money is on it: no units,
cost, value held or account. The text for the post is ready, with the
cashtag, or your own words; the share menu takes both, and where there is
none the image downloads and the text is copied or left to copy. The text is
copied with the share menu too, as X keeps only the image.

Dividends and dates, for an asset with any (held or watched), as a short
list with one explanation: how often it pays with the last full year per
unit, the next ex-date (estimated or announced) with its amount and pay date,
and the next results date when one is known ("estimated" when the company has
not set it); each year's dividends per unit
with the change from the year before; and your payments: the dividends of the
last five years paid while you held units (eight shown, all on request), each
with the units held on its ex-date and whether it was recorded, marked not
received or still to be paid, or a Record button that opens the transaction
sheet filled in (`GET /api/income/assets/:id`).

From the company, for a stock (6, `GET /api/assets/:id/announcements`):
its latest releases on the newswires, newest first, five shown and all on
request, each the headline as written opening the release at TMX Money in a
new tab, with its date and wire. Without any, it says none were found among
the latest; with market data off, that they are not fetched; on a failure,
that they could not be fetched. Not market news or commentary: what the
company says about itself.

The header's star watches the asset or stops watching it (9.11). An asset
not held but watched leads back to the Watchlist.

An ETF or fund has a What the fund holds section (9.13): the split in
effect as two share bars with their tables, and the largest holdings with
the part of the fund they make up. The owner's shows its as-of date
and source (marked when older than a year), with Edit and Clear (back to
TMX's, if there is one). TMX's shows the day it was fetched, with Edit (to
correct it as the owner's own). With Omaha on, a link field and an
Upload a file button (PDF, .xlsx or CSV) read a fact sheet or holdings file
into the editor. Without a usable split
it says the fund counts as Not set, and why TMX's is not used.

### 10.4 Activity (`/transactions`)

Recording a sale shows, above its date, how long the units have been held in
that account (since the day the account last went from no units to some,
before the sale's date) and the asset's thesis when it has one: the decision
can still change.

All transactions, newest first by month, under the account selector and
filtered by kind on the same line; each row gives the day (the month is the
heading) and the account. A sheet
to add, edit or delete one (a dividend or interest takes the amount before
tax and what was received, the tax withheld being the difference: typing
either one fills the other); and the CSV import page (`/transactions/import`)
with its preview.

A buy offers the asset's decisions to buy (9.16) made in the half year before
it, the newest without a buy chosen for a new one; None is always there.

### 10.5 Accounts (`/accounts`)

Each account with its value, unrealized result and share, and a sheet to add,
edit, archive or delete one.

### 10.6 Settings (`/settings`)

Accounts, base currency, the benchmark (what it is now; the S&P 500 with
dividends in one tap, another asset from the picker, or none), the Overview's
layout (long view or chart first), prices and rates (last run, errors,
refresh now), Omaha (on or off, ratios only or amounts too, with what
each sends, news ahead of time), on this device (theme and hidden amounts, kept in the browser),
API keys (read only or full access), backup and restore, about. Choices here
are chips (10), each with its note right under it.

### 10.7 Results (`/results`)

Reached from the foot of the Overview's return: the record for the tax return.
The periods (9.6) by year, as a table under the account selector, and an
optional date range; opening a year shows each asset's realized result, the
dividends and the fees split. Quarters and months are not offered: the
Overview judges results over years.
Export CSV downloads the table as shown.

### 10.8 Income (`/income`)

A main destination, also linked from the Overview's income. Under the account
selector: the dividends to record (9.8), when there are any; then one panel
for the year's cash, Coming or Received: the figure (expected in the next 12
months with the yield at today's prices, or received in the past 12 months),
a bar per month for this month and the next 11 (or the past 11 and this one),
recorded dividends solid and payments to come dashed, each bar opening its
month, then each month's total and payments: recorded, or to come with the
ex-date (a dividend without a pay date yet counts on its ex-date). Last, by
holding: each paying holding's yield, yield on cost and income per year, with
the total.

A switch beside the account selector, Dividends or Results
(`/income?view=results`), shows instead the coming results: the next earnings
date of each stock held (in the account chosen, or the whole portfolio) or
watched, by month, soonest first, with the weekday, the symbol and name
opening its page, Held or Watched, and "estimated" when Nasdaq's data vendor
guesses it (6); then the stocks without a date, in two lines: not announced
yet, or no source for their dates (over the counter, which Nasdaq's lookup
does not list, or listed outside the US and Canada). Earnings dates are also
on each asset's page and the watchlist. API: `GET /api/income/results`
(optional `?account=`) answers `{ rows: [{ assetId, symbol, name, held, date,
estimated }], undated: [{ assetId, symbol, name, held, reason: notAnnounced |
noSource }] }`.

When both companies and funds pay, the year's figure says how much comes from
each, and By holding groups them with a total each. A fund whose price fell while
it paid says by how much under its name (9.17).

### 10.9 Watchlist (`/watchlist`)

The watchlist (9.11): each asset with its price, its checklist (Tests: "Business" and
"Price", each with how many of its tests pass out of those judged ("2/4") and
a box with the stage's result as on the asset's page: a green check when every
test passes, a red X as soon as one fails, a grey dash when none fails but one
is unknown; a test not judged for a bank or insurer left out; hover a box for
each test, its result and its figure) and the earnings
yield with P/E on wide screens ("Loss" for a loss-maker), and, on wide screens, return on equity,
dividend yield and next results date. Your value is optional: when set, the
price has under it how far it is below or above (your value on hover), below
in bold and above quiet, with no green or red (they mean gain and loss).
On a phone the table shows the tests, or the earnings yield when sorted by it,
so it fits without scrolling sideways. A switch sorts by Checklist (the default), Earnings yield or, with a value
on any row, Your value: the deepest discount first, then above, then without
a value. No
day change: a watched price's daily move is noise. Add opens the asset
picker; a row opens the asset. Empty, it explains the idea.

Under the price, "Check value" marks a value that needs checking (9.10), with
why on hover.

### 10.10 Omaha dock

When Omaha is on (9.12), a round button sits above the tab bar on a
phone (it slides away while scrolling down) and in the corner on a desktop.
It opens a sheet with a greeting, what it is looking at, and three questions
that fit the page; the question box is always there.

- Focus: an asset's page is that asset; an account chosen in the Overview's,
  Holdings', Income's, Results' or Activity's filter is that account;
  anywhere else, the whole portfolio.
- The answer streams in. Until the first words, a line says what it is
  reading (your holdings, the business, your income) with the time so far.
  Closing the sheet or losing the connection does not stop the answer: the
  server finishes and keeps it, and the conversation, opened again, shows the
  text so far until it is done. A lost connection is picked up by itself.
  Stop ends an answer; a question that fails or is stopped is not kept, and
  goes back in the box. The list says "Answering now".
- Earlier conversations: listed newest first with their focus and date, to
  open and carry on or delete, one or all, with a second tap to confirm.
- An asset's page says "Talked about with Omaha N times" when it has
  conversations, and opens them.
- On a stock's page, "Test it with Omaha" beside Why I own it starts a
  thesis test on the saved reason; with none saved, or unsaved changes, it
  asks to save first.
- Privacy mode hides amounts in the answers as on the page.

### 10.11 Yearly letter (`/letters`, `/letters/:year`)

Before it is written: what the letter is, whether the year is over, what Omaha
has to go on with links to the holdings without a reason, a box for the
owner's note, and what is sent. While it is written: the text as it comes, the
time so far and Stop; leaving the page does not stop it. Written: the year's
return, the benchmark's and the gap as Wealthai had them, the letter, when it
was written and that a model wrote it, the owner's note, Write it again (for
the year in turn) and Delete. Links to the other years when there are any.
It opens on ink in both themes, with the year and those figures; the text is in
Newsreader, in one column under its headings, and the PDF looks the same. Privacy mode hides amounts, in the PDF too. It prints as a page of its own; on
iPhone and iPad, where an app opened from the Home Screen cannot print, the
button makes the PDF on the device and opens the share sheet. The Overview shows
the letter's cover, a link in the same ink with links to earlier letters under
it: near the top while one is due, being written or at most 30 days old, then
below the year by year table. It shows no returns: the letter's are of the day it
was written, the page's are live.

### 10.12 Compare (`/compare`)

Two to four companies held or watched, chosen on the page and kept in the
address (`?assets=1,2`), reached from the watchlist and from a stock's
business section. A column a company, with rows for the business, the price
and the owner's tests (9.22); the lowest year is under each average, the best
of a row in bold when two or more have it and differ. On a phone each
figure's name is a line above its values, so four fit without scrolling
sideways. Each company's logo, or its initials, is above its symbol. Ask
Omaha, when it is on, asks for the comparison in words.

Share makes an image card of it in the browser, with text for a post, as for
an asset (10.3): logo, symbol and name across the top, up to five rows of the
business (return on equity with its lowest year, return on invested capital,
gross and net margin, debt to equity) and two of the price (price to earnings,
owner earnings yield). A row no company has gives way to interest cover or the
earnings yield when two or more have that. No growth rate is on the card, as
one from a poor first year flatters. Off until ticked: the price against the
owner's value, and how many tests each passes, unknown ones said. Nothing about
the owner's money is on it.

## 11. API keys

Keys are created in Settings and shown once. A `read` key may only use GET and
HEAD, and may not download a backup; anything else answers 403. An `admin` key may do what the web app does.

## 12. Later versions

The order is in `ROADMAP.md`: Omaha's dock, thesis test and ETF fact
sheets, then news and alerts.
