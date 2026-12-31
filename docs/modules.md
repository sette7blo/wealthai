# Wealthai Modules

Where things are. Read the entry for the feature you change, then only its folder.

## Server

| Module | Path | Entry points | Spec |
| --- | --- | --- | --- |
| Wiring | `src/server/app.js`, `index.js` | `createApp`, `defaultProviders` | |
| Config | `src/server/config/` | `loadConfig`, `getCapabilities` | configuration.md |
| Database | `src/server/db/` | `openDatabase`, `MIGRATIONS`, `inTransaction`, `repositories/*` | |
| Shared | `src/server/shared/` | `http.js` (errors, JSON, same-origin), `fields.js` (input checks), `sectors.js` (the GICS sector list and its aliases), `static-client.js` | |
| Profile | `src/server/profile/` | `createProfileService`: `getProfile`, `updateProfile` | instruction.md 3 |
| Accounts | `src/server/accounts/` | `createAccountService`, `toAccount`, `ACCOUNT_KINDS` | 4 |
| Assets | `src/server/assets/` | `createAssetService`, `toAsset` | 5 |
| Market data | `src/server/market-data/` | `createMarketDataService` (`refresh`, `quotes`, `fxTable`, `setPrice`), providers `yahoo.js`, `coingecko.js`, `frankfurter.js`, `profiles.js` (Wikidata country and website, Nasdaq sector), `events.js` (TMX and Nasdaq dividends and earnings dates), `company-refresh.js` (when each followed asset's events and figures are asked for), `financials.js` (Nasdaq, TMX and Yahoo company figures), `report-years.js` (a fiscal year the owner read from the company's report), `home-listing.js` (an ADR's home listing: shares per receipt, dividends, share count), `logos.js` (site icons, coin images), pure `fx.js`; keeps dividend events (`dividendEvents`, `earningsDates`) and company figures (`companyFigures`) | 6 |
| Transactions | `src/server/transactions/` | `createTransactionService`; pure `ledger.js` (`replay`), `validation.js`, `csv.js`, `import.js` | 7, 8 |
| Portfolio | `src/server/portfolio/` | `createPortfolioService` (`summary`, `holdings`, `assetPosition`, `accounts`, `history` (with the benchmark), `periods`, `years`, `ownerView`, `lookThrough`); `owner-views.js`; pure `owner.js`, `checklist.js`, `value-review.js`, `fund-check.js`, `purchase.js`, `year-record.js` (each holding over one year), `allocation.js`, `underlying.js`, `history.js`, `returns.js`, `periods.js`, `cash.js`, `benchmark.js` | 9 |
| Decisions | `src/server/decisions/` | `createDecisionService` (`list`, `create`, `remove`, `find`); the review itself is portfolio's `purchase` | 9.16 |
| Worth a look | `src/server/moments/` | `createMomentService` (`list`, `missing`, `dismiss`, `rearm`, `limits`, `setLimits`), `rules.js` (pure) | 9.21 |
| Omaha's letters | `src/server/adviser/` | `createLetterService` (`letters.js`), `letter-facts.js`, `letter-prompt.js`, `letter-routes.js` | 9.19 |
| News ahead of time | `src/server/adviser/` | `createNewsLookups` (`news.js`: `lookUp`, `status`, `checkedOn`), run hourly by `index.js` | 9.23 |
| Income | `src/server/income/` | `createIncomeService` (`suggestions`, `dismiss`, `summary`, `calendar`, `assetRecord`); pure `dividends.js`, `record.js` | 9.8 |
| Backup | `src/server/backup/` | `createBackupService` | security.md 9 |
| Auth | `src/server/auth/` | `createAuthService`, `authenticate` | 11 |

## REST API

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/version`, `/api/capabilities` | |
| GET, PATCH | `/api/profile` | `baseCurrency`, `benchmarkAssetId`, `longView` |
| GET, POST | `/api/accounts` | |
| GET, PATCH, DELETE | `/api/accounts/:id` | delete refused with history |
| GET, POST | `/api/assets` | POST `{ provider, providerId, currency? }` or manual fields |
| GET, PATCH, DELETE | `/api/assets/:id` | |
| POST | `/api/assets/:id/confirm-value` | the owner's value still holds |
| GET | `/api/assets/:id/logo` | the stored logo image; 404 when none |
| GET, POST | `/api/assets/:id/reports` | the reports kept for Omaha; POST a PDF, `?title=&periodEnd=` (9.18) |
| DELETE | `/api/assets/:id/reports/:reportId` | |
| GET, POST | `/api/assets/:id/prices` | `?from=`; POST sets a manual close |
| DELETE | `/api/assets/:id/prices/:date` | |
| GET | `/api/assets/:id/announcements` | a stock's latest releases from TMX Money (6) |
| GET | `/api/market-data/search` | `?source=yahoo|coingecko&q=` |
| GET | `/api/market-data/status` | |
| POST | `/api/market-data/refresh` | |
| GET | `/api/currencies` | currencies with rates |
| GET, POST | `/api/transactions` | `?account=&asset=&type=`, newest first |
| GET, PATCH, DELETE | `/api/transactions/:id` | |
| POST | `/api/transactions/import/preview`, `/api/transactions/import` | `{ accountId, csv }` |
| GET | `/api/portfolio/summary` | `?account=`; figures in `currency` (the account's when filtered); `underlying` with funds seen through their holdings |
| GET | `/api/portfolio/holdings` | `?account=&closed=1` |
| GET | `/api/portfolio/history` | `?range=1m\|ytd\|1y\|max&account=`; one point per day: value, cost, net invested; `gain` and `returns` for the range |
| GET | `/api/portfolio/periods` | `?group=year\|quarter\|month&from=&to=&account=`; realized, income and fees per period |
| GET | `/api/portfolio/assets/:id/owner` | the owner's view: figures by year, per share, earnings owned, estimate and margin, thesis |
| GET | `/api/portfolio/assets/:id/purchase` | `?quantity=`; what to look at before buying (9.16) |
| GET, POST | `/api/decisions` | `?asset=`; POST `{ assetId, choice, reason, quantity? }` |
| DELETE | `/api/decisions/:id` | |
| GET | `/api/moments` | what is worth the owner's attention (9.21) |
| POST | `/api/moments/dismiss` | `{ keys }` |
| GET, PUT | `/api/assets/:id/limits` | `{ priceBelow, priceAbove, shareAbove }`, null for none |
| GET | `/api/adviser/letters` | Omaha's yearly letters, which can be written and which is due (9.19) |
| GET, POST, DELETE | `/api/adviser/letters/:year` | POST `{ note? }` starts writing, 202 |
| DELETE | `/api/adviser/letters/:year/writing` | stops it |
| GET | `/api/adviser/news` | the news looked up ahead of time: available, stocks held, the last one, failures (9.23) |
| GET | `/api/ai/usage` | what the AI's requests used and cost, this month and last (9.20) |
| GET | `/api/income/assets/:id` | one asset's dividend record and coming dates |
| GET | `/api/portfolio/watchlist` | watched assets against your value (9.11) |
| GET | `/api/portfolio/compare` | `?assets=1,2`: two to four companies side by side (9.22) |
| GET | `/api/portfolio/look-through` | `?account=`; earnings owned per stock and in total |
| GET | `/api/portfolio/years` | `?account=`; each year's time-weighted return next to the benchmark's, and since the start |
| GET | `/api/portfolio/accounts` | per-account figures in the account currency, plus `valueBase` |
| GET | `/api/portfolio/assets/:id` | one asset across accounts |
| GET | `/api/income/suggestions` | `?account=`; dividends paid on units held and not recorded |
| POST | `/api/income/suggestions/dismiss` | `{ accountId, assetId, exDate }`; 204 |
| GET | `/api/income/summary` | `?account=`; yield, yield on cost, next 12 months per holding and in total |
| GET | `/api/income/calendar` | `?from=&to=&account=`; ex-dates, payments, earnings, recorded dividends |
| GET, POST, DELETE | `/api/api-keys`, `/api/api-keys/:id`, `/api/api-keys/current` | POST `{ name, scope }` |
| GET | `/api/backup` | |
| POST | `/api/backup/restore` | archive body, confirm header |

## Client

| Feature | Path | Pages |
| --- | --- | --- |
| App shell | `src/client/app/` | shell, navigation, privacy switch, theme |
| Shared | `src/client/shared/` | `wealth-api.ts`, `income-api.ts`, `owner-api.ts`, `money.ts`, `figures.ts`, `charts.ts`, sheets, page states |
| Overview | `src/client/overview/` | `/`, `/results`, `/income`; `income.ts` (the Overview panel), `years.ts` (year by year) |
| Holdings | `src/client/holdings/` | `/holdings`, `/watchlist` (`watchlist.ts`), `/compare` (`compare.ts`, its rows in `compare-rows.ts`, its shared card in `compare-share.ts`, `compare-card.ts` and `compare-card-image.ts`) |
| Assets | `src/client/assets/` | `/assets/:id`; `asset-picker.ts`, `asset-sheets.ts`, `owner.ts` (with `business.ts`, the tests and figures, and `omaha-knows.ts`, the reports and what was found online), `report-year.ts` (checking a year read from an annual report), `dividend-record.ts`, `value-history.ts`, `fund-check.ts`, `kept-reports.ts` (adding a report), `decisions.ts` (with `purchase-review.ts`), `share-card.ts` (with `share-card-image.ts`, `share-post.ts`) |
| Omaha | `src/client/adviser/` | the dock and its sheet; `/letters`, `/letters/:year` (`letter-page.ts`; the written letter in `letter-sheet.ts`, and `letter-pdf.ts` for iPhone and iPad, with the fonts and measures in `public/fonts/letter-*`) |
| Transactions | `src/client/transactions/` | `/transactions`, `/transactions/import`; `transaction-sheet.ts`, `transaction-list.ts` |
| Accounts | `src/client/accounts/` | `/accounts` |
| Settings | `src/client/settings/` | `/settings`; `benchmark.ts` |
