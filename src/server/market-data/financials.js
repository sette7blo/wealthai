// A company's figures for the owner's view, by where it is listed; keyless,
// asked at most monthly. instruction.md 6.
// - US listings: Nasdaq's company financials, four fiscal years of income
//   statement, balance sheet and cash flow, in thousands of dollars; its
//   quote summary gives the market value, from which the share count follows.
// - TSX listings: TMX Money's quote, current figures only.
// - Anything else: nothing.
import { eventSource } from './events.js'
import { fetchJson, sourceError } from './fetch-json.js'

const AGENT = { 'User-Agent': 'wealthai (self-hosted portfolio tracker)' }
const NASDAQ = 'Nasdaq'
const TMX = 'TMX Money'

// Row label -> field; amounts are in thousands.
const ROWS = {
  incomeStatementTable: { 'Total Revenue': 'revenue', 'Net Income': 'netIncome' },
  balanceSheetTable: { 'Total Equity': 'equity', 'Long-Term Debt': 'longTermDebt', 'Short-Term Debt / Current Portion of Long-Term Debt': 'shortTermDebt', 'Total Assets': 'totalAssets' },
  cashFlowTable: { 'Net Cash Flow-Operating': 'operatingCashFlow', 'Capital Expenditures': 'capitalExpenditures', 'Sale and Purchase of Stock': 'stockIssuedOrBought' }
}

// "$716,924,000" -> 716924000000; "-$2,722,000" -> negative; "--" -> null.
export function thousands(value) {
  const text = String(value ?? '').trim()
  if (!/\d/.test(text)) return null
  const number = Number(text.replace(/[$,\s]/g, ''))
  return Number.isFinite(number) ? number * 1000 : null
}

export function parseNasdaqFinancials(answer) {
  const data = answer?.data
  if (!data?.incomeStatementTable?.headers) return []
  const headers = data.incomeStatementTable.headers
  const columns = Object.keys(headers).filter((key) => key !== 'value1')
  const years = columns.map((key) => {
    const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(headers[key]).trim())
    return match ? { key, periodEnd: `${match[3]}-${match[1].padStart(2, '0')}-${match[2].padStart(2, '0')}`, figures: {} } : null
  }).filter(Boolean)
  for (const [table, fields] of Object.entries(ROWS)) {
    for (const row of data[table]?.rows ?? []) {
      const field = fields[String(row?.value1 ?? '').trim()]
      if (!field) continue
      for (const year of years) {
        const value = thousands(row[year.key])
        if (value !== null) year.figures[field] = value
      }
    }
  }
  return years.filter((year) => Object.keys(year.figures).length).map(({ periodEnd, figures }) => ({ periodEnd, figures }))
}

export function parseNasdaqMarketValue(answer) {
  const value = Number(String(answer?.data?.summaryData?.MarketCap?.value ?? '').replace(/[,$\s]/g, ''))
  return Number.isFinite(value) && value > 0 ? value : null
}

const TMX_FIELDS = { eps: 'eps', peRatio: 'priceEarnings', returnOnEquity: 'returnOnEquity', totalDebtToEquity: 'debtToEquity', priceToBook: 'priceToBook', MarketCap: 'marketValue', shareOutStanding: 'shares' }

export function parseTmxQuote(answer) {
  const quote = answer?.data?.getQuoteBySymbol
  if (!quote) return null
  const figures = {}
  for (const [key, field] of Object.entries(TMX_FIELDS)) {
    // A blank is TMX's "not known" (a ratio of a company losing money), not 0.
    const raw = quote[key]
    if (raw === null || raw === undefined || (typeof raw === 'string' && !raw.trim())) continue
    const value = Number(raw)
    if (Number.isFinite(value)) figures[field] = value
  }
  // TMX gives return on equity in percent.
  if (figures.returnOnEquity !== undefined) figures.returnOnEquity /= 100
  return { currency: /^[A-Z]{3}$/.test(quote.currency ?? '') ? quote.currency : null, figures }
}

export function createFinancialsProvider(fetchImpl = fetch) {
  // { source, currency, years: [{ periodEnd, figures }], current: figures }
  async function lookup(asset) {
    const where = eventSource(asset)
    if (!where || asset.kind !== 'stock') return null
    if (where.source === 'tmx') {
      const query = `{ getQuoteBySymbol(symbol: ${JSON.stringify(where.ticker)}, locale: "en") { eps peRatio returnOnEquity totalDebtToEquity priceToBook MarketCap shareOutStanding currency } }`
      const answer = await fetchJson(fetchImpl, TMX, 'https://app-money.tmx.com/graphql', { ...AGENT, 'Content-Type': 'application/json' }, { method: 'POST', body: JSON.stringify({ query }) })
      if (Array.isArray(answer?.errors) && answer.errors.length && !answer.data) throw sourceError(TMX, 'did not understand the request')
      const quote = parseTmxQuote(answer)
      return quote ? { source: 'tmx', currency: quote.currency ?? asset.currency, years: [], current: quote.figures } : null
    }
    const ticker = encodeURIComponent(where.ticker)
    const years = parseNasdaqFinancials(await fetchJson(fetchImpl, NASDAQ, `https://api.nasdaq.com/api/company/${ticker}/financials?frequency=1`, AGENT))
    if (!years.length) return null
    const marketValue = parseNasdaqMarketValue(await fetchJson(fetchImpl, NASDAQ, `https://api.nasdaq.com/api/quote/${ticker}/summary?assetclass=stocks`, AGENT))
    return { source: 'nasdaq', currency: 'USD', years, current: marketValue ? { marketValue } : {} }
  }
  return { lookup }
}
