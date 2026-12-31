import http from 'node:http'

import { getCapabilities } from './config/capabilities.js'
import { createAuthService } from './auth/service.js'
import { createAuthRoutes } from './auth/routes.js'
import { createProfileService } from './profile/service.js'
import { createProfileRoutes } from './profile/routes.js'
import { createAccountService, toAccount } from './accounts/service.js'
import { createAccountRoutes } from './accounts/routes.js'
import { createAssetService, toAsset } from './assets/service.js'
import { createAssetRoutes } from './assets/routes.js'
import { BREAKDOWN_KINDS, cleanWeights, createBreakdownService } from './assets/breakdowns.js'
import { createTransactionService } from './transactions/service.js'
import { createTransactionRoutes } from './transactions/routes.js'
import { createMarketDataService } from './market-data/service.js'
import { createMarketDataRoutes } from './market-data/routes.js'
import { createBondYieldProvider, createYahooProvider } from './market-data/yahoo.js'
import { createCoinGeckoProvider } from './market-data/coingecko.js'
import { createFrankfurterProvider } from './market-data/frankfurter.js'
import { createProfileProvider } from './market-data/profiles.js'
import { createLogoProvider } from './market-data/logos.js'
import { createEventProvider } from './market-data/events.js'
import { createFinancialsProvider } from './market-data/financials.js'
import { createHomeListingProvider } from './market-data/home-listing.js'
import { createEtfSplitProvider } from './market-data/etf-splits.js'
import { createAnnouncementProvider } from './market-data/announcements.js'
import { createPortfolioService } from './portfolio/service.js'
import { createPortfolioRoutes } from './portfolio/routes.js'
import { createMomentService } from './moments/service.js'
import { createMomentRoutes } from './moments/routes.js'
import { createDecisionService } from './decisions/service.js'
import { createDecisionRoutes } from './decisions/routes.js'
import { createIncomeService } from './income/service.js'
import { createIncomeRoutes } from './income/routes.js'
import { createAiClient } from './ai/client.js'
import { createAiRoutes } from './ai/routes.js'
import { createTally, createUsageLog } from './ai/usage.js'
import { createAdviserService } from './adviser/service.js'
import { createAdviserRoutes } from './adviser/routes.js'
import { createNewsLookups } from './adviser/news.js'
import { createLetterService } from './adviser/letters.js'
import { createLetterRoutes } from './adviser/letter-routes.js'
import { createFactSheetService } from './fact-sheets/service.js'
import { createFactSheetRoutes } from './fact-sheets/routes.js'
import { createReportReader } from './fact-sheets/report-reader.js'
import { createKeptReports } from './fact-sheets/kept-reports.js'
import { fetchDocument } from './fact-sheets/fetch-document.js'
import { createBackupService } from './backup/service.js'
import { createBackupRoutes } from './backup/routes.js'
import { assertSameOriginWrite, httpError, sendJson } from './shared/http.js'
import { handleStaticClientRoute } from './shared/static-client.js'

const READ_METHODS = new Set(['GET', 'HEAD'])

export function defaultProviders(config, fetchImpl = fetch) {
  const coingecko = createCoinGeckoProvider(fetchImpl, { apiKey: config.marketData.coingeckoApiKey })
  return {
    yahoo: createYahooProvider(fetchImpl),
    bondYield: createBondYieldProvider(fetchImpl),
    coingecko,
    fx: createFrankfurterProvider(fetchImpl),
    profile: createProfileProvider(fetchImpl),
    events: createEventProvider(fetchImpl),
    financials: createFinancialsProvider(fetchImpl),
    homeListing: createHomeListingProvider(fetchImpl),
    etfSplits: createEtfSplitProvider(fetchImpl),
    announcements: createAnnouncementProvider(fetchImpl),
    logo: createLogoProvider(fetchImpl, { coinImage: async (id) => (await coingecko.describe(id)).image })
  }
}

// Builds the HTTP server for an open database. Feature routes are tried in
// order; each returns true when it handled the request. Features meet only
// here: one gets another's functions passed in, never imports its internals.
export function createApp({ config, db, clientDist, providers = defaultProviders(config), today, pauseMs, aiFetch = fetch, documentFetch = fetchDocument, now }) {
  const authRoutes = createAuthRoutes(createAuthService(db))
  // The benchmark is priced from the first trade, like a holding.
  const profileService = createProfileService(db, {
    today: () => clock(),
    assetExists: (id) => Boolean(assetService.getRow(id)),
    onBenchmarkChanged: (id) => {
      if (config.marketData.enabled) marketDataService.refresh({ assetIds: [id] }).catch(() => {})
    }
  })
  const clock = today ?? (() => new Date().toISOString().slice(0, 10))

  // Built after the services they call, on first use.
  let transactionService
  let marketDataService
  let decisionService
  let momentService
  const accountService = createAccountService(db, { countTransactions: (id) => transactionService.countForAccount(id) })
  const assetService = createAssetService(db, {
    describe: (provider, providerId, currency) => marketDataService.describe(provider, providerId, currency),
    countTransactions: (id) => transactionService.countForAsset(id),
    // The price beside each value the owner sets.
    priceOf: (id) => marketDataService.quotes().get(id)?.price ?? null,
    today: clock,
    // A new asset gets its prices at once, in the background.
    onCurrencyChanged: (id) => { marketDataService.reprice(id).catch(() => {}) },
    onWatched: (id) => {
      if (config.marketData.enabled) marketDataService.follow(id).catch(() => {})
    },
    onCreated: (id) => {
      if (config.marketData.enabled) marketDataService.refresh({ assetIds: [id] }).catch(() => {})
    },
    onWebsiteChanged: (id) => {
      if (config.marketData.enabled) marketDataService.refresh({ assetIds: [id] }).catch(() => {})
    }
  })
  const breakdownService = createBreakdownService(db, { getAsset: (id) => assetService.getAsset(id), marketSplits: () => marketDataService.marketSplits() })
  const accountRows = () => accountService.listAccounts()
  transactionService = createTransactionService(db, {
    inTotals: (id) => accountRows().find((entry) => entry.id === id)?.inTotals !== false,
    getAccountRow: (id) => {
      const account = accountRows().find((entry) => entry.id === id)
      return account ? { id: account.id, name: account.name, currency: account.currency, cost_method: account.costMethod } : null
    },
    getAssetRow: (id) => {
      const row = assetService.getRow(id)
      return row ? toAsset(row) : null
    },
    getDecision: (id) => decisionService.find(id),
    findAssetsBySymbol: (symbol) => assetService.findBySymbol(symbol),
    today: clock,
    // An older trade may need older prices; fetch them in the background.
    onChanged: (assetIds) => {
      const ids = assetIds.filter((id) => id !== null)
      if (config.marketData.enabled && ids.length) marketDataService.refresh({ assetIds: ids }).catch(() => {})
    }
  })
  marketDataService = createMarketDataService(db, {
    providers,
    enabled: config.marketData.enabled,
    listAssets: () => assetService.rows(),
    getAsset: (id) => assetService.getRow(id),
    unprofiledAssets: () => assetService.unprofiled(),
    fillProfile: (id, profile) => assetService.fillProfile(id, profile),
    unlogoedAssets: () => assetService.unlogoed(),
    saveLogo: (id, logo) => assetService.saveLogo(id, logo),
    firstTradeDates: () => transactionService.firstDates(),
    earliestTradeDate: () => transactionService.earliestDate(),
    benchmarkAssetId: () => profileService.getProfile().benchmarkAssetId,
    watchedAssetIds: () => assetService.rows().filter((row) => row.watched_since).map((row) => Number(row.id)),
    pauseMs,
    // A limit the owner dismissed may be told again once the price went back.
    onPrices: () => momentService.rearm(),
    today: clock
  })
  const portfolioService = createPortfolioService({
    accountRows: () => accountRows().map((account) => ({ id: account.id, name: account.name, cost_method: account.costMethod, track_cash: account.trackCash ? 1 : 0, currency: account.currency, kind: account.kind, notes: account.notes, archived: account.archived ? 1 : 0, in_totals: account.inTotals ? 1 : 0, created_at: account.createdAt })),
    assetRows: () => assetService.rows(),
    transactionRows: () => transactionService.rows(),
    quotes: () => marketDataService.quotes(),
    closes: (to) => marketDataService.closes(to),
    today: clock,
    fxTable: () => marketDataService.fxTable(),
    baseCurrency: () => profileService.getProfile().baseCurrency,
    toAsset,
    ownerValues: (id) => assetService.valueHistory(id),
    toAccount,
    benchmarkAssetId: () => profileService.getProfile().benchmarkAssetId,
    dividendEvents: () => marketDataService.dividendEvents(),
    companyFigures: () => marketDataService.companyFigures(),
    earningsDates: () => marketDataService.earningsDates(),
    estimatedEarnings: () => marketDataService.estimatedEarnings(),
    bondYield: () => marketDataService.bondYield(),
    marginWanted: () => profileService.getProfile().marginWanted,
    breakdowns: () => breakdownService.allBreakdowns()
  })
  decisionService = createDecisionService(db, {
    // The day's price, value, checklist and weights, never the request's.
    review: (assetId, quantity) => portfolioService.purchase(assetId, quantity),
    buysOf: (decisionId) => transactionService.fromDecision(decisionId),
    today: clock
  })
  // What is worth telling the owner, by rules alone: no AI is asked.
  momentService = createMomentService(db, {
    assets: () => {
      const weights = new Map(portfolioService.holdings().holdings.map((holding) => [holding.asset.id, holding.weight]))
      return portfolioService.valueStates().map(({ asset, price, review, results, figuresTo }) => ({
        id: asset.id, symbol: asset.symbol, name: asset.name, kind: asset.kind, currency: asset.currency, watched: asset.watched,
        held: weights.has(asset.id), weight: weights.get(asset.id) ?? null, price, value: asset.valueEstimate, review, thesis: asset.thesis, reports: results, mer: asset.mer, figuresTo
      }))
    },
    assetExists: (id) => Boolean(assetService.getRow(id)),
    largestShare: () => profileService.getProfile().largestShare,
    marginWanted: () => profileService.getProfile().marginWanted,
    today: clock
  })
  const incomeService = createIncomeService(db, {
    accountRows: () => accountService.listAccounts(),
    assetRows: () => assetService.listAssets(),
    transactionRows: () => transactionService.rows(),
    holdings: (options) => portfolioService.holdings(options),
    fundChecks: (ids) => portfolioService.fundChecks(ids),
    dividendEvents: () => marketDataService.dividendEvents(),
    earningsDates: () => marketDataService.earningsDates(),
    estimatedEarnings: () => marketDataService.estimatedEarnings(),
    earningsUnlisted: () => marketDataService.earningsUnlisted(),
    fxTable: () => marketDataService.fxTable(),
    baseCurrency: () => profileService.getProfile().baseCurrency,
    today: clock
  })

  const usageLog = createUsageLog(db, { today: clock })
  const ai = getCapabilities(config).adviser ? createAiClient({ baseUrl: config.ai.baseUrl, apiKey: config.ai.apiKey, fetch: aiFetch, onUsage: usageLog.record }) : null
  // A fact sheet's text goes to the AI; the owner saves the split it proposes.
  const factSheetService = createFactSheetService({
    ai,
    model: config.ai.textModel,
    reasoningEffort: config.ai.reasoningEffort,
    profile: () => profileService.getProfile(),
    getAsset: (id) => assetService.getAsset(id),
    isFund: (asset) => BREAKDOWN_KINDS.has(asset.kind),
    cleanWeights,
    fetchDocument: documentFetch
  })
  // A company report's statements go to the AI; the owner saves the year
  // it proposes through market data.
  const reportReader = createReportReader({
    ai,
    model: config.ai.textModel,
    reasoningEffort: config.ai.reasoningEffort,
    profile: () => profileService.getProfile(),
    getAsset: (id) => assetService.getAsset(id),
    companyFigures: (id) => marketDataService.companyFigures().get(id) ?? null,
    today: clock
  })
  const keptReports = createKeptReports(db, { getAsset: (id) => assetService.getAsset(id), today: clock })
  // Omaha reads through these functions only; none of them writes.
  const readers = {
    summary: (options) => portfolioService.summary(options),
    missing: () => momentService.missing(),
    accounts: () => portfolioService.accounts(),
    accountRows: () => accountService.listAccounts(),
    history: (options) => portfolioService.history(options),
    years: (options) => portfolioService.years(options),
    periods: (options) => portfolioService.periods(options),
    assetPosition: (id) => portfolioService.assetPosition(id),
    ownerView: (id) => portfolioService.ownerView(id),
    compare: (ids) => portfolioService.compare(ids),
    lookThrough: (options) => portfolioService.lookThrough(options),
    watchlist: () => portfolioService.watchlist(),
    incomeSummary: (options) => incomeService.summary(options),
    incomeCalendar: (options) => incomeService.calendar(options),
    transactions: (options) => transactionService.list(options),
    assets: () => assetService.listAssets(),
    keptReports: (id) => keptReports.list(id),
    searchReports: (id, query, options) => keptReports.search(id, query, options),
    today: clock
  }
  const newsLookups = createNewsLookups(db, {
    ai,
    model: config.ai.textModel,
    reasoningEffort: config.ai.reasoningEffort,
    webSearch: config.ai.webSearch,
    profile: () => profileService.getProfile(),
    stocks: () => portfolioService.holdings().holdings.filter(({ asset, quantity }) => asset.kind === 'stock' && quantity > 0)
      .map(({ asset, weight }) => ({ id: asset.id, symbol: asset.symbol, name: asset.name, weight: weight ?? 0 })),
    log: profileService.newsLog,
    today: clock,
    now
  })
  const adviserService = createAdviserService(db, {
    ai,
    model: config.ai.textModel,
    reasoningEffort: config.ai.reasoningEffort,
    profile: () => profileService.getProfile(),
    // The one thing Omaha writes besides its conversations: a note it
    // proposes, kept only when the owner accepts it.
    proposeNote: (text, conversationId) => profileService.propose(text, conversationId),
    reasons: { list: () => profileService.reasonDrafts(), propose: (assetId, text, conversationId) => profileService.draftReason(assetId, text, conversationId) },
    webSearch: config.ai.webSearch,
    createTally,
    readers: { ...readers, newsCheckedOn: (id) => newsLookups.checkedOn(id) }
  })
  // The yearly letter: one request with the year's facts, and no tools.
  const letterService = createLetterService(db, {
    ai,
    model: config.ai.textModel,
    reasoningEffort: config.ai.reasoningEffort,
    profile: () => profileService.getProfile(),
    readers: {
      ...readers,
      holdings: () => portfolioService.holdings().holdings,
      holdingYear: (span) => portfolioService.holdingYear(span),
      decisions: () => decisionService.list(),
      firstTrade: () => transactionService.earliestDate()
    }
  })

  const featureRoutes = [
    authRoutes,
    createProfileRoutes(profileService),
    createAccountRoutes(accountService),
    createMarketDataRoutes(marketDataService),
    createAssetRoutes(assetService, breakdownService),
    createTransactionRoutes(transactionService),
    createPortfolioRoutes(portfolioService),
    createDecisionRoutes(decisionService),
    createMomentRoutes(momentService),
    createIncomeRoutes(incomeService),
    createAdviserRoutes(adviserService, { news: newsLookups }),
    createLetterRoutes(letterService),
    createAiRoutes(usageLog),
    createFactSheetRoutes(factSheetService, reportReader, keptReports),
    createBackupRoutes(createBackupService(db, { dataDir: config.server.dataDir }))
  ]

  async function handle(req, res) {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`)
    const isApi = url.pathname.startsWith('/api/')

    if (isApi) assertSameOriginWrite(req)
    const apiKey = isApi ? authRoutes.authenticate(req) : null
    // A read key looks; it never changes anything.
    if (apiKey?.scope === 'read' && !READ_METHODS.has(req.method)) throw httpError('This API key can only read', 403)
    // A backup holds every key's hash and the whole history: full access only.
    if (apiKey?.scope === 'read' && url.pathname.startsWith('/api/backup')) throw httpError('This API key cannot download backups', 403)

    if (req.method === 'GET' && url.pathname === '/api/capabilities') {
      sendJson(res, 200, getCapabilities(config))
      return
    }

    if (req.method === 'GET' && url.pathname === '/api/version') {
      sendJson(res, 200, { version: config.version })
      return
    }

    for (const routes of featureRoutes) {
      if (await routes.handle(req, res, url, apiKey)) return
    }

    if (!isApi && handleStaticClientRoute(req, res, url, clientDist)) return

    sendJson(res, 404, { error: 'Not found' })
  }

  const server = http.createServer(async (req, res) => {
    try {
      await handle(req, res)
    } catch (error) {
      const status = error.statusCode || 500
      // Errors raised on purpose (a source that cannot be reached is 502) keep
      // their message; anything unexpected is logged and stays generic.
      const expected = Boolean(error.statusCode) && status !== 500
      if (!expected) console.error(error)

      // A second response would throw here and take the process down.
      if (res.headersSent) {
        res.destroy()
        return
      }

      sendJson(res, status, {
        error: expected ? error.message : 'Internal server error'
      })
    }
  })

  // Prices and rates are fetched at startup and every few hours by index.js.
  server.refreshMarketData = () => marketDataService.refresh()
  // One company's news at most, at night, when the owner turned it on.
  server.lookUpNews = () => newsLookups.lookUp()
  server.marketDataEnabled = config.marketData.enabled

  return server
}
