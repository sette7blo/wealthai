// Prices and exchange rates: fetched from the providers, kept per day, and
// read by the portfolio. A failing source never stops the others; its error
// is kept in the status for Settings. instruction.md 6.
import { createDividendRepository } from '../db/repositories/dividends.js'
import { createFinancialsRepository, REPORT_SOURCE } from '../db/repositories/financials.js'
import { createFundSplitRepository } from '../db/repositories/fund-splits.js'
import { createFxRateRepository } from '../db/repositories/fx-rates.js'
import { createPriceRepository } from '../db/repositories/prices.js'
import { createSettingsRepository } from '../db/repositories/settings.js'
import { httpError } from '../shared/http.js'
import { gicsSector } from '../shared/sectors.js'
import { eventSource, mergeEchoes } from './events.js'
import { isoDate } from './fetch-json.js'
import { createCompanyRefresh, EARNINGS_KEY, UNLISTED_KEY } from './company-refresh.js'
import { createFxTable } from './fx.js'
import { createReportYears } from './report-years.js'

const STATUS_KEY = 'marketData.lastRun'
export const BOND_KEY = 'marketData.bondYield'
const DATE = /^\d{4}-\d{2}-\d{2}$/
const ANNOUNCEMENT_HOURS = 6
const SOURCES = new Set(['yahoo', 'coingecko'])
// How far back each source's history reaches for an asset page: five years
// of stocks; a year of coins, all CoinGecko's free plan gives.
const LOOKBACK_DAYS = { yahoo: 5 * 365 + 1, coingecko: 365 }
const SLACK_MS = 7 * 86_400_000

export function createMarketDataService(db, { providers, enabled = true, listAssets, getAsset, unprofiledAssets = () => [], fillProfile = () => {}, unlogoedAssets = () => [], saveLogo = () => {}, firstTradeDates, earliestTradeDate, benchmarkAssetId = () => null, watchedAssetIds = () => [], onPrices = () => {}, pauseMs = 2500, today = () => isoDate(Date.now()) }) {
  const prices = createPriceRepository(db)
  const fxRates = createFxRateRepository(db)
  const settings = createSettingsRepository(db)
  const dividends = createDividendRepository(db)
  const financials = createFinancialsRepository(db)
  const fundSplits = createFundSplitRepository(db)
  const { refreshEvents, refreshUsEarnings, refreshFinancials, refreshEtfSplits } = createCompanyRefresh({ providers, listAssets, dividends, financials, fundSplits, settings, today, pause: (ms) => pause(ms), pauseMs, fxTable: () => fxTable(), lastClose: (assetId, from) => prices.history(assetId, from).at(-1)?.close ?? null })
  let running = null
  let fxCache = null
  let fxKey = null

  const daysAgo = (days) => isoDate(Date.parse(`${today()}T00:00:00Z`) - days * 86_400_000)
  const pause = (ms) => (ms ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve())

  function fxTable() {
    const key = fxRates.fingerprint()
    if (key !== fxKey) {
      fxCache = createFxTable(fxRates.all())
      fxKey = key
    }
    return fxCache
  }

  // The newest close of each asset and the one before it.
  function quotes() {
    const map = new Map()
    for (const row of prices.latestTwo()) {
      const quote = map.get(row.asset_id)
      if (!quote) map.set(row.asset_id, { price: row.close, date: row.date, previous: null })
      else quote.previous = row.close
    }
    return map
  }

  // Every asset's closes up to a day: Map assetId -> [[date, close]].
  function closes(to = today()) {
    const map = new Map()
    for (const row of prices.allUntil(to)) {
      const id = Number(row.asset_id)
      if (!map.has(id)) map.set(id, [])
      map.get(id).push([row.date, row.close])
    }
    return map
  }

  async function refreshFx(errors) {
    const from = fxRates.lastDate() ?? earliestTradeDate() ?? daysAgo(30)
    try {
      fxRates.upsert(await providers.fx.series(from))
    } catch (error) {
      errors.push({ assetId: null, symbol: 'Exchange rates', message: error.message })
    }
  }

  async function refreshAsset(asset, firstDates, errors) {
    const provider = providers[asset.provider]
    if (!provider) return false
    // The benchmark has no trades; it goes back as far as the portfolio.
    const firstTrade = firstDates.get(asset.id) ?? (asset.id === benchmarkAssetId() ? earliestTradeDate() ?? undefined : undefined)
    // History starts at the earlier of the first trade and the source's
    // lookback. It is fetched in full when it was never asked from that far
    // back (a new asset, a backdated trade, an import); a week of slack
    // covers weekends and holidays. Otherwise only the new days.
    const lookback = daysAgo(LOOKBACK_DAYS[asset.provider] ?? 30)
    const wanted = firstTrade && firstTrade < lookback ? firstTrade : lookback
    const asked = prices.requestedFrom(asset.id) ?? prices.firstDate(asset.id)
    const behind = !asked || Date.parse(asked) - Date.parse(wanted) > SLACK_MS
    // Dividends come in the same answer (Yahoo); prices stored before they
    // were kept need one more full fetch.
    const dividendsAsked = asset.provider === 'yahoo' ? dividends.requestedFrom(asset.id) : wanted
    const dividendsBehind = !dividendsAsked || Date.parse(dividendsAsked) - Date.parse(wanted) > SLACK_MS
    const from = behind || dividendsBehind ? wanted : prices.lastDate(asset.id) ?? wanted
    try {
      const answer = await provider.history(asset, from)
      // A source may send dividends with the closes (Yahoo).
      const closes = Array.isArray(answer) ? answer : answer.closes
      const rows = closes.filter((row) => row.date >= from && row.date <= today())
      prices.upsert(asset.id, rows, asset.provider)
      const paid = (answer.dividends ?? []).filter((row) => row.exDate <= today() && row.currency)
      if (paid.length) dividends.upsert(asset.id, paid, asset.provider)
      if (asset.provider === 'yahoo' && from === wanted) dividends.setRequestedFrom(asset.id, wanted)
      prices.setRequestedFrom(asset.id, behind || !asked ? wanted : asked)
      return true
    } catch (error) {
      errors.push({ assetId: asset.id, symbol: asset.symbol, message: error.message })
      return false
    }
  }

  // Each stock's country and sector, looked up once. A source that fails is
  // tried again next run; one that knows nothing is not.
  async function refreshProfiles(assetIds, errors) {
    if (!providers.profile) return
    for (const asset of unprofiledAssets().filter((entry) => !assetIds || assetIds.includes(Number(entry.id)))) {
      try {
        const profile = await providers.profile.lookup(asset)
        fillProfile(Number(asset.id), profile)
        // Kept as given, and named so the sector list can learn it.
        if (profile.sector && !gicsSector(profile.sector)) {
          const message = `Unknown sector "${profile.sector}", kept as given`
          console.warn(`${asset.symbol}: ${message}`)
          errors.push({ assetId: Number(asset.id), symbol: asset.symbol, message })
        }
      } catch (error) {
        errors.push({ assetId: Number(asset.id), symbol: asset.symbol, message: error.message })
      }
    }
  }

  // Each asset's logo, looked for once; a source that fails is tried again.
  async function refreshLogos(assetIds, errors) {
    if (!providers.logo) return
    const wanted = unlogoedAssets().filter((entry) => !assetIds || assetIds.includes(Number(entry.id)))
    for (const [index, asset] of wanted.entries()) {
      if (index > 0 && asset.provider === 'coingecko') await pause(pauseMs)
      try {
        saveLogo(Number(asset.id), await providers.logo.logo(asset))
      } catch (error) {
        errors.push({ assetId: Number(asset.id), symbol: asset.symbol, message: error.message })
      }
    }
  }

  // Pay dates and upcoming dividends and earnings from the exchanges, for
  // assets that have trades, weekly. A failure is tried again next run.
  // Map assetId -> { source, currentSource, currency, years: [{ periodEnd,
  // figures }] oldest first, current: figures, reportYears: [periodEnd] the
  // owner read from the company's report }.
  function companyFigures() {
    const map = new Map()
    for (const row of financials.all()) {
      const id = Number(row.asset_id)
      if (!map.has(id)) map.set(id, { source: null, currentSource: null, currency: row.currency, years: [], current: {}, reportYears: [] })
      const entry = map.get(id)
      if (row.period_end === 'current') {
        entry.current[row.field] = row.value
        entry.currentSource ??= row.source
      } else {
        if (row.source === REPORT_SOURCE) {
          if (!entry.reportYears.includes(row.period_end)) entry.reportYears.push(row.period_end)
        } else entry.source ??= row.source
        let year = entry.years.find((item) => item.periodEnd === row.period_end)
        if (!year) entry.years.push(year = { periodEnd: row.period_end, figures: {} })
        year.figures[row.field] = row.value
      }
    }
    // The source named is the fetched years' one, else the current figures'.
    for (const entry of map.values()) entry.source ??= entry.currentSource ?? REPORT_SOURCE
    return map
  }


  // Map assetId -> [{ exDate, payDate, amount, currency, source }], oldest first.
  function dividendEvents() {
    const map = new Map()
    for (const row of dividends.allDividends()) {
      const id = Number(row.asset_id)
      if (!map.has(id)) map.set(id, [])
      map.get(id).push({ exDate: row.ex_date, payDate: row.pay_date ?? null, amount: row.amount, currency: row.currency, source: row.source })
    }
    for (const [id, events] of map) map.set(id, mergeEchoes(events))
    return map
  }

  // Map assetId -> [date], oldest first.
  function earningsDates() {
    const map = new Map()
    for (const row of dividends.allEarnings()) {
      const id = Number(row.asset_id)
      if (!map.has(id)) map.set(id, [])
      map.get(id).push(row.date)
    }
    return map
  }

  // Earnings dates estimated by Nasdaq's data vendor, not set by the
  // company: "assetId:date".
  function estimatedEarnings() {
    return new Set(dividends.allEarnings().filter((row) => row.source === 'nasdaq-estimate').map((row) => `${Number(row.asset_id)}:${row.date}`))
  }

  // Stocks with no source for their earnings dates: listed where no source
  // covers (not the US or Canada), or US stocks Nasdaq does not list (over
  // the counter).
  function earningsUnlisted() {
    const unlisted = new Set(settings.getMany([UNLISTED_KEY])[UNLISTED_KEY] ?? [])
    return new Set(listAssets().filter((asset) => asset.kind === 'stock' && (!eventSource(asset) || unlisted.has(asset.id))).map((asset) => asset.id))
  }

  // Once a day; a failure keeps the last known yield.
  async function refreshBondYield(errors) {
    if (!providers.bondYield) return
    if (settings.getMany([BOND_KEY])[BOND_KEY]?.checked === today()) return
    try {
      settings.setMany([[BOND_KEY, { ...(await providers.bondYield.latest()), checked: today() }]])
    } catch (error) {
      errors.push({ assetId: null, symbol: '10-year Treasury', message: error.message })
    }
  }

  // { date, value } as a fraction, or null.
  function bondYield() {
    const known = settings.getMany([BOND_KEY])[BOND_KEY]
    return Number.isFinite(known?.value) ? { date: known.date, value: known.value } : null
  }

  async function run(assetIds) {
    const startedAt = new Date().toISOString()
    const errors = []
    await refreshFx(errors)
    const firstDates = new Map(firstTradeDates().map((row) => [row.asset_id, row.date]))
    const assets = listAssets().filter((asset) => asset.provider !== 'manual' && (!assetIds || assetIds.includes(asset.id)))
    let updated = 0
    for (const [index, asset] of assets.entries()) {
      // CoinGecko's free API allows only a few requests a minute.
      if (index > 0 && asset.provider === 'coingecko') await pause(pauseMs)
      if (await refreshAsset(asset, firstDates, errors)) updated++
    }
    await refreshProfiles(assetIds, errors)
    await refreshLogos(assetIds, errors)
    const followed = new Set([...firstDates.keys(), ...watchedAssetIds()])
    await refreshEvents(assetIds, followed, errors)
    await refreshFinancials(assetIds, followed, errors)
    await refreshEtfSplits(assetIds, followed, errors)
    if (!assetIds) await refreshUsEarnings(followed, errors)
    if (!assetIds) await refreshBondYield(errors)
    const status = { startedAt, finishedAt: new Date().toISOString(), assets: assets.length, updated, errors }
    if (!assetIds) settings.setMany([[STATUS_KEY, status]])
    onPrices()
    return status
  }

  // One refresh at a time. A full refresh asked for while another full one
  // runs shares it; anything else waits its turn.
  let runningFull = null
  function refresh({ assetIds = null } = {}) {
    if (!enabled) throw httpError('Market data is turned off (MARKET_DATA_ENABLED=false).', 409)
    if (!assetIds && runningFull) return runningFull
    const previous = running ?? Promise.resolve()
    const next = previous.catch(() => {}).then(() => run(assetIds))
    const settle = () => {
      if (running === next) running = null
      if (runningFull === next) runningFull = null
    }
    next.then(settle, settle)
    running = next
    if (!assetIds) runningFull = next
    return next
  }

  // A newly watched asset: its own refresh now, and for a US stock the next
  // full refresh (within hours) runs the earnings sweep again for its dates.
  function follow(assetId) {
    const asset = listAssets().find((row) => Number(row.id) === assetId)
    if (asset?.kind === 'stock' && eventSource(asset)?.source === 'nasdaq') settings.setMany([[EARNINGS_KEY, '']])
    return refresh({ assetIds: [assetId] })
  }

  // A coin now priced in another currency: its old prices go, all of them
  // are fetched again.
  function reprice(assetId) {
    prices.removeAll(assetId)
    return enabled ? refresh({ assetIds: [assetId] }) : Promise.resolve(null)
  }

  function status() {
    return { enabled, running: Boolean(running), lastRun: settings.getMany([STATUS_KEY])[STATUS_KEY] ?? null, currencies: fxTable().currencies() }
  }

  async function search(source, query) {
    if (!enabled) throw httpError('Market data is turned off; add the asset with a manual price.', 409)
    if (!SOURCES.has(source)) throw httpError('Search source must be yahoo or coingecko', 400)
    const text = typeof query === 'string' ? query.trim() : ''
    if (text.length < 1 || text.length > 60) throw httpError('Search for 1 to 60 characters', 400)
    return providers[source].search(text)
  }

  async function describe(provider, providerId, currency) {
    if (!enabled) throw httpError('Market data is turned off; add the asset with a manual price.', 409)
    return providers[provider].describe(providerId, currency)
  }

  function requireAsset(assetId) {
    const asset = getAsset(assetId)
    if (!asset) throw httpError('Asset not found', 404)
    return asset
  }

  // A company's latest releases, fetched when its page asks and kept for six
  // hours; a failure answers the last ones fetched, or the error.
  const announced = new Map()
  async function announcements(assetId) {
    const asset = requireAsset(assetId)
    if (!enabled) return { enabled: false, items: [] }
    if (!providers.announcements) return { enabled: true, items: null }
    const kept = announced.get(assetId)
    if (kept && Date.now() - kept.at < ANNOUNCEMENT_HOURS * 3_600_000) return { enabled: true, items: kept.items }
    try {
      const items = await providers.announcements.latest(asset)
      announced.set(assetId, { at: Date.now(), items })
      return { enabled: true, items }
    } catch (error) {
      if (kept) return { enabled: true, items: kept.items }
      throw error
    }
  }

  const { saveReportYear, removeReportYear } = createReportYears({ financials, companyFigures, requireAsset, today })

  function history(assetId, from) {
    requireAsset(assetId)
    if (from !== undefined && from !== null && !DATE.test(from)) throw httpError('from must be a date (YYYY-MM-DD)', 400)
    return prices.history(assetId, from ?? undefined)
  }

  // A manual close wins over fetched ones for that day; it is how an asset
  // without a source gets a price.
  function setPrice(assetId, input = {}) {
    requireAsset(assetId)
    const date = input.date ?? today()
    if (typeof date !== 'string' || !DATE.test(date) || Number.isNaN(Date.parse(date))) throw httpError('date must be a date (YYYY-MM-DD)', 400)
    if (date > today()) throw httpError('A price cannot be in the future', 400)
    const close = Number(input.close)
    if (!Number.isFinite(close) || close < 0) throw httpError('close must be a number of at least 0', 400)
    prices.upsert(assetId, [{ date, close }], 'manual')
    onPrices()
    return { date, close, source: 'manual' }
  }

  // A close set by hand goes; the source's close for that day, which it
  // replaced, is fetched again. Failing that, the day stays without one.
  async function removePrice(assetId, date) {
    const asset = requireAsset(assetId)
    if (!prices.removeManual(assetId, date)) throw httpError('No price set by hand on that day', 404)
    const provider = providers[asset.provider]
    if (!enabled || !provider) return
    try {
      const answer = await provider.history(asset, date)
      const closes = Array.isArray(answer) ? answer : answer.closes
      prices.upsert(assetId, closes.filter((row) => row.date === date), asset.provider)
    } catch (error) {
      console.warn(`${asset.symbol}: the close of ${date} was not fetched again: ${error.message}`)
    }
  }

  // asset id -> a TSX ETF's split from the market, with why it is not used.
  const marketSplits = () => fundSplits.all()

  return { refresh, follow, reprice, status, search, describe, announcements, quotes, closes, fxTable, history, setPrice, removePrice, saveReportYear, removeReportYear, dividendEvents, earningsDates, estimatedEarnings, earningsUnlisted, companyFigures, marketSplits, bondYield }
}
