# Wealthai Architecture

How the code is organised and the boundaries it keeps. `scripts/check-architecture.mjs`
enforces the parts that can be checked; change it together with this file.

---

## 1. Purpose

A small codebase that an agent can change one feature at a time without loading
the rest. See ADR 004 for why.

## 2. Principles

- Node with `node:sqlite`, no runtime dependencies. Raw SQL, no ORM.
- Feature folders own their routes, service and logic.
- Features meet in `src/server/app.js`, which passes one feature's functions to
  another. A feature never imports another's internals or repository.
- Pure logic (the ledger, FX, CSV parsing, allocation, provider parsers) lives
  in its own files with no I/O, so it is tested directly.
- The web app uses only the public REST API.

## 3. Repository structure

```text
src/server/
  index.js            start, schedule market-data refreshes, shut down
  app.js              wiring: services, routes, API key scope, errors
  config/             environment and capabilities
  db/                 connection, migrations, transaction helper, repositories/
  shared/             http helpers, field checks, static client
  <feature>/          routes.js, service.js and the feature's own logic
src/client/
  app/                shell, navigation, routes, theme, styles
  shared/             DOM, http, sheets, money formatting, charts, API client
  <feature>/          pages.ts, page modules, styles.css
tests/                server tests (node --test), helpers/, client/
docs/                 this file, the spec, modules, security, decisions/
```

## 4. Server

`http.createServer` with one handler. For `/api/*`:

1. Refuse cross-site browser writes (`Sec-Fetch-Site`).
2. Authenticate a Bearer key if one is sent; a `read` key may only GET or HEAD.
3. Try each feature's `routes.handle(req, res, url)` in order until one returns
   true. Then the static client, then 404.

Errors with a `statusCode` other than 500 keep their message; anything else is
logged and answered "Internal server error".

### Feature layout

```text
<feature>/routes.js    HTTP only: parse, call the service, send JSON
<feature>/service.js   validation and behaviour; the feature's contract
<feature>/*.js         pure pieces (ledger.js, csv.js, fx.js, ...)
```

## 5. Database

One SQLite file. Migrations are append-only entries in `db/migrations.js`; a
database from a newer version is refused. Tables: `settings`, `api_keys`,
`accounts`, `assets`, `transactions`, `prices`, `fx_rates`. Holdings and results
are never stored (ADR 002, ADR 003).

## 6. Features and dependencies

| Server feature | Owns | Repositories | May import |
| --- | --- | --- | --- |
| `profile` | base currency | settings | |
| `accounts` | accounts | accounts | |
| `assets` | assets, a fund's sector and country split | assets, breakdowns, value-estimates | |
| `transactions` | transactions, ledger, CSV import | transactions | |
| `market-data` | providers, prices, FX rates, dividend events, company figures, ETF splits, refresh | prices, fx-rates, settings, dividends, financials, fund-splits | |
| `portfolio` | holdings, summary, allocation, underlying (read only) | none | `transactions` (the pure ledger) |
| `decisions` | the owner's decisions about purchases | decisions | |
| `moments` | what is worth the owner's attention, their limits on an asset, what they dismissed | moments | |
| `income` | dividend suggestions, yield, calendar | dismissed-dividends | |
| `ai` | the AI provider client (streaming, tool calls), what its requests used and cost | ai-usage | |
| `adviser` | conversations, Omaha's tools and their allow-listed views, its web findings, the yearly letters | conversations, findings, letters | |
| `fact-sheets` | fetching and reading a fact sheet (PDF or page) into a proposed split and holdings, and a company's annual report into a proposed fiscal year; the reports kept and their search | reports | |
| `backup` | backup and restore of the database file | none | |
| `auth` | API keys and scopes | api-keys | |

Cross-feature needs are passed in by `app.js`:

- `accounts` and `assets` get transaction counts (to refuse deleting history).
- `assets` gets the last price, kept beside each value the owner sets.
- `assets` gets `describe` from market data, and starts a price refresh for a new asset.
- `transactions` gets account and asset lookups, symbol search for imports, and
  starts a price refresh for the assets it changes.
- `market-data` gets the asset list and first trade dates.
- `portfolio` gets rows, quotes, the FX table, the base currency, the
  benchmark asset, dividend events and company figures.
- `decisions` gets the purchase review from the portfolio and the buys that name
  a decision from `transactions`, which gets the decision lookup in turn.
- `moments` gets each asset with its weight, price, value and results from the
  portfolio, and the largest share from `profile`; market data tells it when
  prices changed.
- `profile` checks a benchmark asset exists and starts its price refresh.
- `income` gets rows, the portfolio's holdings and fund checks, dividend events and earnings
  dates from market data, the FX table and the base currency.
- `adviser` gets the AI client (only when configured), the profile, and read
  functions only: the portfolio's and income's answers, transactions, accounts,
  assets, decisions and the reports kept. It is given nothing that writes.
- `assets` gets the market's ETF splits from market data; the owner's split wins.
- `portfolio` gets every fund's split in effect and saved holdings, to spread it in the allocation and see through it in the underlying view.
- `fact-sheets` gets the AI client, the profile, the asset lookup and the
  breakdown's name rules; it returns a proposal and saves nothing. Its
  report reader also gets the company figures from market data, which
  saves the year the owner checked.

## 7. Client

A Vite-built TypeScript app with no framework. `app/main.ts` is the only place
features are mounted; each feature exports `pages` from `pages.ts`. Pages build
DOM with `shared/dom.ts` (`textContent`, never `innerHTML`). All portfolio API
calls and types are in `shared/wealth-api.ts` (income's in `shared/income-api.ts`, the owner's view in `shared/owner-api.ts`); money, percentages and privacy
mode in `shared/money.ts`; charts in `shared/charts.ts`.

Client features: `app`, `overview`, `holdings`, `assets`, `transactions`,
`accounts`, `settings`, `shared`. The transaction sheet and list live in
`transactions` and are used by the asset page and the Overview's dividend suggestions; the asset picker lives in
`assets` and is used by the transaction sheet.

## 8. Client and server boundary

The client never imports server code, never sees secrets, and reads only
`/api/capabilities` for what is turned on.

## 9. Capabilities

`/api/capabilities` answers `{ marketData: boolean, adviser: boolean }`. Without
market data the asset picker offers only manual assets; without Omaha its
settings explain how to set it up and nothing else shows it.

## 10. Market data

Providers are objects with `search`, `describe` and `history` (prices) or
`series` (FX), built with an injected `fetch`. Tests pass fakes through
`createApp({ providers })` and never reach the network. Adding a source means a
new provider file and a value in the `assets.provider` check (a migration).

## 11. API keys

`auth` stores hashed keys with a scope (`admin` or `read`). `app.js` applies the
scope before any route runs.

## 12. Tests

- `tests/*.test.js`: server tests. Pure modules directly; everything else
  through the real app on a free port with fake providers (`tests/helpers/app.js`).
- `tests/client/*.test.ts`: client logic that needs no DOM.
- `npm run check` runs the architecture check, both suites and the build.

## 13. Enforcement

`npm run arch` checks file size (400 lines at most), generic file names,
client/server imports, cross-feature imports and repository access against the
table in section 6, and that client code names no server secret.

## 14. Changing the architecture

Change this file, `docs/modules.md` and the checker in the same change, and
record the reason in `docs/decisions/`.
