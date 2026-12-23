# Wealthai Roadmap

Direction and sequence only. **Detail lives in GitHub Issues**:
[open issues](https://github.com/sette7blo/wealthai/issues).

- This file answers *what order, and where are we?*
- An issue answers *what exactly, in which files, and how do we know it works?*

Neither duplicates the other. If a line here needs a paragraph, it needs an issue.

Product spec: [`docs/instruction.md`](docs/instruction.md). Where code lives:
[`docs/modules.md`](docs/modules.md). Read [`AGENTS.md`](AGENTS.md) first.

## Working agreement

Work is tracked as issues using the **Agent task** template:

| Label | Meaning |
|---|---|
| `needs-spec` | Captured, not yet actionable. Needs a brief before anyone codes. |
| `ready` | Spec'd well enough to start with no other context. |
| `priority: high` / `medium` / `low` | Ordering within `ready`. |
| `idea` | Not committed to. May never be built. |

Start a session with `gh issue list --repo sette7blo/wealthai --label ready`. One
issue, one PR, squash-merged with `Closes #N`. Milestones are releases, so
`[Unreleased]` in `CHANGELOG.md` is whatever is closed in the open milestone.

## Where we are

**Released:** `v0.9.0` (2026-12-20).

**Next:** `v0.10.0`, the owner's own judgment, written down and tested, in this
order:

1. Figures to trust: #235, #236, #237.
2. #238 Omaha helps write why you own each holding.
3. #239 a review before buying, with the decision kept (with #217).
4. #240 outdated values, and earlier ones kept.
5. #241 a check that fits funds.
6. #216 kept annual report text, then #9 the yearly letter, written by Omaha
   from those reasons and decisions.

## Sequence

| Milestone | Scope | Status |
|---|---|---|
| `v0.1.0` | Accounts, assets (Yahoo, CoinGecko, manual), transactions with average and FIFO cost, CSV import, prices and ECB rates, holdings, realized and unrealized results, fees, dividends, allocation, privacy mode, read-only API keys, backup, per-account currencies, stock country and sector, asset logos | released |
| `v0.2.0` | Value and return over time (1M, YTD, 1Y, max), time-weighted and money-weighted return, a value chart, per-period realized results and fees, cash per account, five years of prices | released |
| `v0.3.0` | GICS sector names, suggested dividends and an income calendar with yield and earnings dates, the yearly comparison with the S&P 500 and a long view, the owner's view (business figures, look-through earnings, value estimate, thesis), a watchlist | released |
| `v0.4.0` | Omaha: an AI chat over the read-only services that thinks like Buffett, with page focus and kept conversations; test my thesis; ETF sector and country from fact sheets | released |
| `v0.5.0` | The UX pass in Buffett's spirit (Overview, Holdings, asset page, Income, watchlist by earnings yield), the S&P 500 with dividends as benchmark, accounts in totals, cash conversion, dividends by what was received, a fund's MER, the chart share image | released |
| `v0.6.0` | Why you own it as text, a share card of an asset, yearly figures from Yahoo for every TSX listing, earnings without one-time items, ADR dividends and share count from the home listing, the watchlist checklist of seven tests | released |
| `v0.7.0` | The checklist's eighth test, return on assets, with banks and insurers judged apart; the checklist first on an asset's page with the figure behind each test; the checklist on a share card; Omaha reads it | released |
| `v0.8.0` | The annual report reader, the company's own announcements, the Income Results view, a fund's split from its holdings spreadsheet, the checklist as the Buffett guide's two-stage funnel, owner earnings with maintenance spending and IFRS leases, OTC receipts' profiles, Omaha's new name | released |
| `v0.9.0` | Omaha, the partner: buybacks and the margin of safety in the checklist (#218, #219), its character (#213), retained earnings and margin steadiness (#215), the owner profile (#214) | released |
| `v0.10.0` | Figures to trust (#235, #236, #237), reasons (#238), decisions (#239), values over time (#240), funds (#241), kept report text (#216), the yearly letter (#9), Omaha speaking first with alerts (#217, #10) | next |
| after | comparing companies (#231), what is missing (#232), news ahead of time (#233) | planned |
| later | SEC EDGAR history with an optional contact email | waiting |

## Product principles

Wealthai follows Warren Buffett's way of investing: it helps an owner of
businesses, not a trader. Long periods come before today's move; a business is
judged by its earnings, return on equity, debt and owner earnings; value is the
owner's own estimate, with a margin of safety; the reason for owning something
is written down; costs and trading are kept in view; an S&P 500 index fund is
the honest yardstick. Wealthai shows facts and the owner's notes, and which of
the owner's tests a business passes. It never predicts prices. Omaha, the
optional AI partner, gives its opinion against the owner's own rules; the
owner decides (`docs/omaha.md`).

## Standing constraints

- Every web app action is a REST endpoint; agents use only those.
- Transactions are the ledger; holdings and results are never stored.
- Only symbols leave the server for price lookups, never amounts.
- Every feature works without AI and without market data.
- No data source may require the user's email or an account; optional keys are
  off by default. Sources are verified live and named in `docs/configuration.md`.
