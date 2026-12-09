// Prices and exchange rates: fetched from the providers, kept per day, and
// read by the portfolio. A failing source never stops the others; its error
// is kept in the status for Settings. instruction.md 6.
import { createDividendRepository } from '../db/repositories/dividends.js'
import { createFinancialsRepository } from '../db/repositories/financials.js'
import { createFxRateRepository } from '../db/repositories/fx-rates.js'
import { createPriceRepository } from '../db/repositories/prices.js'
import { createSettingsRepository } from '../db/repositories/settings.js'
import { httpError } from '../shared/http.js'
import { gicsSector } from '../shared/sectors.js'
import { eventSource } from './events.js'
import { isoDate } from './fetch-json.js'
import { createFxTable } from './fx.js'

const STATUS_KEY = 'marketData.lastRun'
const DATE = /^\d{4}-\d{2}-\d{2}$/
const SOURCES = new Set(['yahoo', 'coingecko'])
// How far back each source's history reaches for an asset page: five years
// of stocks; a year of coins, all CoinGecko's free plan gives.
const LOOKBACK_DAYS = { yahoo: 5 * 365 + 1, coingecko: 365 }
const SLACK_MS = 7 * 86_400_000
// Upcoming dividends and earnings are asked for at most once a week per asset;
// US earnings dates come from four weeks of Nasdaq's daily calendar.
const EVENT_DAYS = 7
const EARNINGS_AHEAD_DAYS = 28
const EARNINGS_KEY = 'marketData.earningsSweep'
// Company figures change quarterly: asked at most once a month per stock.
const FINANCIAL_DAYS = 30

export function createMarketDataService(db, { providers, enabled = true, listAssets, getAsset, unprofiledAssets = () => [], fillProfile = () => {}, unlogoedAssets = () => [], saveLogo = () => {}, firstTradeDates, earliestTradeDate, benchmarkAssetId = () => null, pauseMs = 2500, today = () => isoDate(Date.now()) }) {
  const prices = createPriceRepository(db)
  const fxRates = createFxRateRepository(db)
  const settings = createSettingsRepository(db)
  const dividends = createDividendRepository(db)
  const financials = createFinancialsRepository(db)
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
  async function refreshEvents(assetIds, firstDates, errors) {
    if (!providers.events) return
    const wanted = listAssets().filter((asset) => eventSource(asset) && (assetIds ? assetIds.includes(asset.id) : firstDates.has(asset.id)))
    for (const asset of wanted) {
      const checked = dividends.checkedAt(asset.id)
      if (checked && Date.parse(today()) - Date.parse(checked) < EVENT_DAYS * 86_400_000) continue
      try {
        const found = await providers.events.lookup(asset)
        const source = eventSource(asset).source
        dividends.upsert(asset.id, found.dividends.map((row) => ({ ...row, currency: row.currency ?? asset.currency })), source)
        if (source === 'tmx') dividends.setEarnings(asset.id, found.earnings.filter((date) => date >= today()), source, today())
        dividends.setChecked(asset.id, today())
      } catch (error) {
        errors.push({ assetId: asset.id, symbol: asset.symbol, message: error.message })
      }
    }
  }

  // Nasdaq's earnings calendar names every US listing reporting on a day.
  async function refreshUsEarnings(firstDates, errors) {
    if (!providers.events) return
    const us = listAssets().filter((asset) => firstDates.has(asset.id) && asset.kind === 'stock' && eventSource(asset)?.source === 'nasdaq')
    if (!us.length) return
    const last = settings.getMany([EARNINGS_KEY])[EARNINGS_KEY]
    if (last && Date.parse(today()) - Date.parse(last) < EVENT_DAYS * 86_400_000) return
    const byTicker = new Map(us.map((asset) => [eventSource(asset).ticker, []]))
    try {
      for (let day = 0; day < EARNINGS_AHEAD_DAYS; day++) {
        const date = isoDate(Date.parse(`${today()}T00:00:00Z`) + day * 86_400_000)
        const weekday = new Date(`${date}T00:00:00Z`).getUTCDay()
        if (weekday === 0 || weekday === 6) continue
        if (day > 0) await pause(Math.min(pauseMs, 1000))
        for (const symbol of await providers.events.earningsDay(date)) byTicker.get(symbol)?.push(date)
      }
    } catch (error) {
      errors.push({ assetId: null, symbol: 'Earnings calendar', message: error.message })
      return
    }
    for (const asset of us) dividends.setEarnings(asset.id, byTicker.get(eventSource(asset).ticker), 'nasdaq', today())
    settings.setMany([[EARNINGS_KEY, today()]])
  }

  // Each stock's business figures, monthly, for stocks with trades.
  async function refreshFinancials(assetIds, firstDates, errors) {
    if (!providers.financials) return
    const wanted = listAssets().filter((asset) => asset.kind === 'stock' && eventSource(asset) && (assetIds ? assetIds.includes(asset.id) : firstDates.has(asset.id)))
    for (const asset of wanted) {
      const checked = financials.checkedAt(asset.id)
      if (checked && Date.parse(today()) - Date.parse(checked) < FINANCIAL_DAYS * 86_400_000) continue
      try {
        const found = await providers.financials.lookup(asset)
        if (found) financials.replace(asset.id, found, today())
        else financials.setChecked(asset.id, today())
      } catch (error) {
        errors.push({ assetId: asset.id, symbol: asset.symbol, message: error.message })
      }
    }
  }

  // Map assetId -> { source, currency, years: [{ periodEnd, figures }] oldest
  // first, current: figures }.
  function companyFigures() {
    const map = new Map()
    for (const row of financials.all()) {
      const id = Number(row.asset_id)
      if (!map.has(id)) map.set(id, { source: row.source, currency: row.currency, years: [], current: {} })
      const entry = map.get(id)
      if (row.period_end === 'current') entry.current[row.field] = row.value
      else {
        let year = entry.years.find((item) => item.periodEnd === row.period_end)
        if (!year) entry.years.push(year = { periodEnd: row.period_end, figures: {} })
        year.figures[row.field] = row.value
      }
    }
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
    await refreshEvents(assetIds, firstDates, errors)
    await refreshFinancials(assetIds, firstDates, errors)
    if (!assetIds) await refreshUsEarnings(firstDates, errors)
    const status = { startedAt, finishedAt: new Date().toISOString(), assets: assets.length, updated, errors }
    if (!assetIds) settings.setMany([[STATUS_KEY, status]])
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
    return { date, close, source: 'manual' }
  }

  function removePrice(assetId, date) {
    requireAsset(assetId)
    if (!prices.remove(assetId, date)) throw httpError('No price on that day', 404)
  }

  return { refresh, status, search, describe, quotes, closes, fxTable, history, setPrice, removePrice, dividendEvents, earningsDates, companyFigures }
}
