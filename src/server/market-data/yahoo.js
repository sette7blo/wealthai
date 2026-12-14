// Stocks, ETFs and funds from Yahoo Finance's public chart and search
// endpoints. Unofficial: they can change, so every field is checked.
import { fetchJson, isoDate, sourceError } from './fetch-json.js'

const SOURCE = 'Yahoo Finance'
const KINDS = { EQUITY: 'stock', ETF: 'etf', MUTUALFUND: 'fund', CRYPTOCURRENCY: 'crypto', FUTURE: 'commodity', INDEX: 'other', CURRENCY: 'other' }

// Some exchanges quote in a minor unit: pence in London, cents in
// Johannesburg, agorot in Tel Aviv. Prices are kept in the main currency.
const MINOR_UNITS = { GBp: ['GBP', 100], GBX: ['GBP', 100], ZAc: ['ZAR', 100], ZAC: ['ZAR', 100], ILA: ['ILS', 100] }

export function quoteCurrency(code) {
  if (typeof code !== 'string' || !code) return { currency: null, divisor: 1 }
  const minor = MINOR_UNITS[code]
  return minor ? { currency: minor[0], divisor: minor[1] } : { currency: code.toUpperCase(), divisor: 1 }
}

export function yahooKind(type) {
  return KINDS[String(type ?? '').toUpperCase()] ?? 'other'
}

// Closes from a chart answer, skipping days without a close.
export function parseChart(answer) {
  const result = answer?.chart?.result?.[0]
  if (!result) throw sourceError(SOURCE, answer?.chart?.error?.description || 'no data for this symbol')
  const times = Array.isArray(result.timestamp) ? result.timestamp : []
  const closes = result.indicators?.quote?.[0]?.close ?? []
  const meta = result.meta ?? {}
  const { currency, divisor } = quoteCurrency(meta.currency)
  const byDate = new Map()
  times.forEach((seconds, index) => {
    const close = closes[index]
    if (Number.isFinite(close) && close >= 0) byDate.set(isoDate(seconds * 1000), close / divisor)
  })
  // The latest trade can be newer than the last daily bar.
  if (Number.isFinite(meta.regularMarketPrice) && Number.isFinite(meta.regularMarketTime)) {
    byDate.set(isoDate(meta.regularMarketTime * 1000), meta.regularMarketPrice / divisor)
  }
  // Dividends per share by ex-date, adjusted for later splits like the closes.
  const dividends = Object.values(result.events?.dividends ?? {})
    .filter((event) => Number.isFinite(event?.date) && Number.isFinite(event?.amount) && event.amount > 0)
    .map((event) => ({ exDate: isoDate(event.date * 1000), amount: event.amount / divisor, currency }))
    .sort((a, b) => a.exDate.localeCompare(b.exDate))
  return {
    currency,
    dividends,
    name: meta.longName || meta.shortName || meta.symbol || null,
    kind: yahooKind(meta.instrumentType),
    closes: [...byDate].map(([date, close]) => ({ date, close })).sort((a, b) => a.date.localeCompare(b.date))
  }
}

// Toronto writes a share class with a dot ("BBD.B", "RCI.B"), Yahoo with a
// dash and the exchange ("BBD-B.TO"). A dot and one letter can also be an
// exchange (VOD.L, SAP.F), so the Toronto spelling is searched as well, not
// instead. instruction.md 6.
export function torontoSpelling(query) {
  const match = /^([A-Za-z0-9]{1,6})\.([A-Za-z])$/.exec(query.trim())
  return match ? `${match[1]}-${match[2]}.TO`.toUpperCase() : null
}

export function createYahooProvider(fetchImpl = fetch) {
  async function search(query) {
    const toronto = torontoSpelling(query)
    // The extra search failing leaves the search as typed.
    const [found, asTyped] = await Promise.all([toronto ? searchYahoo(toronto).catch(() => []) : [], searchYahoo(query)])
    const seen = new Set()
    return [...found, ...asTyped].filter((result) => !seen.has(result.providerId) && seen.add(result.providerId))
  }

  async function searchYahoo(query) {
    const url = `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(query)}&quotesCount=10&newsCount=0`
    const answer = await fetchJson(fetchImpl, SOURCE, url)
    return (answer?.quotes ?? [])
      .filter((quote) => typeof quote?.symbol === 'string' && quote.isYahooFinance !== false)
      .map((quote) => ({
        provider: 'yahoo',
        providerId: quote.symbol,
        symbol: quote.symbol,
        name: quote.longname || quote.shortname || quote.symbol,
        kind: yahooKind(quote.quoteType),
        exchange: quote.exchDisp || quote.exchange || ''
      }))
  }

  async function chart(symbol, from) {
    const start = Math.floor(Date.parse(`${from}T00:00:00Z`) / 1000)
    const end = Math.floor(Date.now() / 1000) + 86_400
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?period1=${start}&period2=${end}&interval=1d&events=div`
    return parseChart(await fetchJson(fetchImpl, SOURCE, url))
  }

  async function describe(symbol) {
    const from = isoDate(Date.now() - 7 * 86_400_000)
    const { currency, name, kind } = await chart(symbol, from)
    if (!currency) throw sourceError(SOURCE, 'did not say which currency this symbol trades in')
    return { symbol, name: name || symbol, kind, currency }
  }

  // Closes and dividends come in the same answer.
  async function history(asset, from) {
    const { closes, dividends } = await chart(asset.provider_id, from)
    return { closes, dividends }
  }

  return { search, describe, history }
}

// The US 10-year Treasury yield (Yahoo's ^TNX, quoted in percent): what a
// safe bond pays, the bar Buffett sets for a business's earnings yield.
export function createBondYieldProvider(fetchImpl = fetch) {
  async function latest() {
    const end = Math.floor(Date.now() / 1000) + 86_400
    const { closes } = parseChart(await fetchJson(fetchImpl, SOURCE, `https://query1.finance.yahoo.com/v8/finance/chart/%5ETNX?period1=${end - 14 * 86_400}&period2=${end}&interval=1d`))
    const last = closes.at(-1)
    if (!last || !(last.close > 0)) throw sourceError(SOURCE, 'no 10-year Treasury yield')
    return { date: last.date, value: last.close / 100 }
  }
  return { latest }
}
