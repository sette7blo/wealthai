// Upcoming dividends and earnings dates, by where a stock is listed. Both are
// the APIs behind the exchanges' own websites, free and keyless but not
// published services: asked rarely, and a failure only leaves the dividends
// from Yahoo's history. Only symbols are sent. instruction.md 6.
// - TSX and TSX Venture (.TO, .V): TMX Money. Dividends with pay dates, and
//   the next earnings date once announced.
// - US listings (no suffix): Nasdaq. Dividends with pay dates for Nasdaq
//   listings (NYSE ones answer empty), and earnings dates from its daily
//   earnings calendar, which covers every US listing.
// - Anything else: nothing here; the next dividend is estimated from history.
import { fetchJson, sourceError } from './fetch-json.js'

const AGENT = { 'User-Agent': 'wealthai (self-hosted portfolio tracker)' }
const TMX = 'TMX Money'
const NASDAQ = 'Nasdaq'
const DATE = /^\d{4}-\d{2}-\d{2}$/

// Where an asset's events come from, and the ticker to ask with.
export function eventSource(asset) {
  if (asset.provider !== 'yahoo' || !['stock', 'etf'].includes(asset.kind)) return null
  const match = /^([A-Z0-9][A-Z0-9.\-]*?)(?:\.([A-Z]{1,2}))?$/.exec(String(asset.provider_id).toUpperCase())
  if (!match) return null
  if (!match[2]) return { source: 'nasdaq', ticker: match[1] }
  // TMX writes class shares with a dot: "BBD-B.TO" is "BBD.B".
  if (match[2] === 'TO' || match[2] === 'V') return { source: 'tmx', ticker: match[1].replace(/-/g, '.') }
  return null
}

// "11/16/2026" -> "2026-11-16"
export function usDate(value) {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(value ?? '').trim())
  return match ? `${match[3]}-${match[1].padStart(2, '0')}-${match[2].padStart(2, '0')}` : null
}

const money = (value) => {
  const number = Number(String(value ?? '').replace(/[$,\s]/g, ''))
  return Number.isFinite(number) && number > 0 ? number : null
}

export function parseTmx(answer) {
  const rows = answer?.data?.getDividendsForSymbol?.dividends ?? []
  const dividends = rows
    .filter((row) => DATE.test(row?.exDate ?? '') && Number.isFinite(row?.amount) && row.amount > 0)
    .map((row) => ({ exDate: row.exDate, payDate: DATE.test(row.payableDate ?? '') ? row.payableDate : null, amount: row.amount, currency: /^[A-Z]{3}$/.test(row.currency ?? '') ? row.currency : null }))
  const earnings = (answer?.data?.getUpComingEventsForSymbol ?? []).find((event) => event?.type === 'earnings' && DATE.test(event.date ?? ''))
  return { dividends, earnings: earnings ? [earnings.date] : [] }
}

export function parseNasdaqDividends(answer) {
  const rows = answer?.data?.dividends?.rows ?? []
  return rows
    .filter((row) => String(row?.type ?? 'Cash').toLowerCase() === 'cash')
    .map((row) => ({ exDate: usDate(row.exOrEffDate), payDate: usDate(row.paymentDate), amount: money(row.amount), currency: /^[A-Z]{3}$/.test(row.currency ?? '') ? row.currency : 'USD' }))
    .filter((row) => row.exDate && row.amount)
}

// One day of Nasdaq's earnings calendar: the symbols reporting that day.
export function parseEarningsDay(answer) {
  return (answer?.data?.rows ?? []).map((row) => String(row?.symbol ?? '').toUpperCase()).filter(Boolean)
}

// Nasdaq's next earnings date for one US listing: { date, estimated } or
// null. "estimated to report" is its data vendor's guess from past dates;
// "expected to report" is a date the company has set.
export function parseEarningsDate(answer) {
  // A symbol Nasdaq does not list (an over-the-counter stock): no source.
  if ((answer?.status?.bCodeMessage ?? []).some((entry) => entry?.code === 1001)) return { unlisted: true }
  const match = /(estimated|expected)\*? to report earnings on\s+(\d{2})\/(\d{2})\/(\d{4})/.exec(String(answer?.data?.reportText ?? ''))
  return match ? { date: `${match[4]}-${match[2]}-${match[3]}`, estimated: match[1] === 'estimated' } : null
}

export function createEventProvider(fetchImpl = fetch) {
  async function tmx(ticker) {
    const query = `{ getDividendsForSymbol(symbol: ${JSON.stringify(ticker)}, page: 1, batch: 12) { dividends { exDate amount currency payableDate } } getUpComingEventsForSymbol(symbol: ${JSON.stringify(ticker)}) { date type } }`
    const answer = await fetchJson(fetchImpl, TMX, 'https://app-money.tmx.com/graphql', { ...AGENT, 'Content-Type': 'application/json' }, { method: 'POST', body: JSON.stringify({ query }) })
    if (Array.isArray(answer?.errors) && answer.errors.length && !answer.data) throw sourceError(TMX, 'did not understand the request')
    return parseTmx(answer)
  }

  async function nasdaq(ticker) {
    const answer = await fetchJson(fetchImpl, NASDAQ, `https://api.nasdaq.com/api/quote/${encodeURIComponent(ticker)}/dividends?assetclass=stocks`, AGENT)
    return { dividends: parseNasdaqDividends(answer), earnings: [] }
  }

  // { dividends: [{ exDate, payDate, amount, currency }], earnings: [date] }
  async function lookup(asset) {
    const where = eventSource(asset)
    if (!where) return { dividends: [], earnings: [] }
    return where.source === 'tmx' ? tmx(where.ticker) : nasdaq(where.ticker)
  }

  async function earningsDay(date) {
    return parseEarningsDay(await fetchJson(fetchImpl, NASDAQ, `https://api.nasdaq.com/api/calendar/earnings?date=${date}`, AGENT))
  }

  async function earningsDate(ticker) {
    return parseEarningsDate(await fetchJson(fetchImpl, NASDAQ, `https://api.nasdaq.com/api/analyst/${encodeURIComponent(ticker)}/earnings-date`, AGENT))
  }

  return { lookup, earningsDay, earningsDate }
}

// One dividend listed twice: a source moves an ex-date by a day or two and the
// old date stays stored. Events of one asset a few days apart with the same
// amount and currency are one payment; the one with a pay date stays, else the
// later. events: one asset's, oldest first.
const ECHO_DAYS = 5
export function mergeEchoes(events) {
  const kept = []
  for (const event of events) {
    const last = kept.at(-1)
    const echo = last && last.currency === event.currency && Math.abs(last.amount - event.amount) < 1e-9 &&
      (Date.parse(event.exDate) - Date.parse(last.exDate)) / 86_400_000 <= ECHO_DAYS
    if (!echo) kept.push(event)
    else if (event.payDate || !last.payDate) kept[kept.length - 1] = event
  }
  return kept
}
