// A company's figures for the owner's view, by where it is listed; keyless,
// asked at most monthly. instruction.md 6.
// - US listings: Nasdaq's company financials, four fiscal years of income
//   statement, balance sheet and cash flow, in thousands of dollars; its
//   quote summary gives the market value, from which the share count follows.
// - TSX listings: TMX Money's quote, current figures only.
// - Either one, when it has no years: Yahoo Finance's fundamentals timeseries
//   (the unofficial host of the prices), up to four fiscal years in the
//   company's reporting currency. The share count comes from TMX, or from
//   Nasdaq's market value over its last close, never from Yahoo: an ADR's
//   price is for a bundle of the shares Yahoo counts.
// - Anything else: nothing.
import { eventSource } from './events.js'
import { fetchJson, sourceError } from './fetch-json.js'

const AGENT = { 'User-Agent': 'wealthai (self-hosted portfolio tracker)' }
const NASDAQ = 'Nasdaq'
const TMX = 'TMX Money'
const YAHOO = 'Yahoo Finance'
const DATE = /^\d{4}-\d{2}-\d{2}$/

// Row label -> field; amounts are in thousands.
const ROWS = {
  incomeStatementTable: { 'Total Revenue': 'revenue', 'Net Income': 'netIncome', 'Gross Profit': 'grossProfit', 'Earnings Before Interest and Tax': 'operatingEarnings', 'Interest Expense': 'interestExpense', 'Earnings Before Tax': 'pretaxIncome', 'Income Tax': 'incomeTax' },
  balanceSheetTable: { 'Total Equity': 'equity', 'Long-Term Debt': 'longTermDebt', 'Short-Term Debt / Current Portion of Long-Term Debt': 'shortTermDebt', 'Total Assets': 'totalAssets', 'Fixed Assets': 'plantAndEquipment' },
  cashFlowTable: { 'Net Cash Flow-Operating': 'operatingCashFlow', 'Capital Expenditures': 'capitalExpenditures', 'Depreciation': 'depreciation', 'Sale and Purchase of Stock': 'stockIssuedOrBought' }
}

// Nasdaq splits the change in working capital into these cash flow rows;
// their sum is Yahoo's single figure (checked on Amazon, Costco, Disney).
const WORKING_CAPITAL_ROWS = new Set(['Accounts Receivable', 'Changes in Inventories', 'Other Operating Activities', 'Liabilities'])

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
  for (const row of data.cashFlowTable?.rows ?? []) {
    if (!WORKING_CAPITAL_ROWS.has(String(row?.value1 ?? '').trim())) continue
    for (const year of years) {
      const value = thousands(row[year.key])
      if (value !== null) year.figures.workingCapitalChange = (year.figures.workingCapitalChange ?? 0) + value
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
  // The quoted class's shares; earnings belong to every class (Bombardier's
  // class B is 88M of its 99M shares).
  const total = Number(quote.totalSharesOutStanding)
  if (Number.isFinite(total) && total > (figures.shares ?? 0)) figures.shares = total
  return { currency: /^[A-Z]{3}$/.test(quote.currency ?? '') ? quote.currency : null, figures }
}

// Yahoo series -> field. Revenue is the total, else the operating revenue.
// Shares issued less bought is the common stock's, else all capital stock's
// (Transat's 2025 "repurchase" was not of its common shares). Normalized
// income is net income without unusual items such as a gain on debt.
const YAHOO_TYPES = {
  annualTotalRevenue: 'totalRevenue',
  annualOperatingRevenue: 'operatingRevenue',
  annualNetIncomeCommonStockholders: 'netIncome',
  annualNormalizedIncome: 'normalizedIncome',
  annualStockholdersEquity: 'equity',
  annualLongTermDebt: 'longTermDebt',
  annualCurrentDebt: 'shortTermDebt',
  annualTotalAssets: 'totalAssets',
  annualOperatingCashFlow: 'operatingCashFlow',
  annualCapitalExpenditure: 'capitalExpenditures',
  annualNetPPE: 'plantAndEquipment',
  annualGrossProfit: 'grossProfit',
  annualEBIT: 'operatingEarnings',
  annualInterestExpense: 'interestExpense',
  annualPretaxIncome: 'pretaxIncome',
  annualTaxProvision: 'incomeTax',
  annualReconciledDepreciation: 'depreciation',
  annualChangeInWorkingCapital: 'workingCapitalChange',
  // Lease principal due within a year, on the balance sheet.
  annualCurrentCapitalLeaseObligation: 'leasesDue',
  // Paid to shareholders (signed as money out), and shares at the year's end:
  // for the return on retained earnings (instruction.md 9.10).
  annualCashDividendsPaid: 'dividendsPaid',
  annualOrdinarySharesNumber: 'sharesOutstanding',
  annualNetCommonStockIssuance: 'netCommonIssued',
  annualIssuanceOfCapitalStock: 'stockIssued',
  annualRepurchaseOfCapitalStock: 'stockBought'
}

// { currency, years: [{ periodEnd, figures }] } or null. Figures in more than
// one currency are not used.
export function parseYahooFinancials(answer) {
  const years = new Map()
  const currencies = new Set()
  for (const series of answer?.timeseries?.result ?? []) {
    const type = series?.meta?.type?.[0]
    const field = YAHOO_TYPES[type]
    if (!field) continue
    for (const point of series[type] ?? []) {
      const value = point?.reportedValue?.raw
      if (point?.periodType !== '12M' || !DATE.test(point.asOfDate ?? '') || !Number.isFinite(value)) continue
      if (/^[A-Z]{3}$/.test(point.currencyCode ?? '')) currencies.add(point.currencyCode)
      if (!years.has(point.asOfDate)) years.set(point.asOfDate, {})
      years.get(point.asOfDate)[field] = value
    }
  }
  if (currencies.size !== 1) return null
  const result = [...years.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([periodEnd, raw]) => {
    const { totalRevenue, operatingRevenue, netCommonIssued, stockIssued, stockBought, ...figures } = raw
    const revenue = totalRevenue ?? operatingRevenue
    if (revenue !== undefined) figures.revenue = revenue
    if (netCommonIssued !== undefined) figures.stockIssuedOrBought = netCommonIssued
    else if (stockIssued !== undefined || stockBought !== undefined) figures.stockIssuedOrBought = (stockIssued ?? 0) + (stockBought ?? 0)
    return { periodEnd, figures }
  }).filter((year) => Object.keys(year.figures).length)
  return result.length ? { currency: [...currencies][0], years: withoutRecurringItems(result) } : null
}

// "One-time" items that move income by more than a quarter, the same way,
// in every year (at least three) are not one-time: Yahoo's income before
// them is left out and net income stands. Enel's are gains Yahoo takes off
// every year; a company with charges every year bears them as costs.
const RECURRING_SHARE = 0.25
export function withoutRecurringItems(years) {
  const gaps = years.filter(({ figures: f }) => Number.isFinite(f.netIncome) && Number.isFinite(f.normalizedIncome))
    .map(({ figures: f }) => (f.netIncome - f.normalizedIncome) / Math.abs(f.netIncome))
  const recurring = gaps.length >= 3 && (gaps.every((gap) => gap > RECURRING_SHARE) || gaps.every((gap) => gap < -RECURRING_SHARE))
  return recurring ? years.map(({ periodEnd, figures: { normalizedIncome, ...figures } }) => ({ periodEnd, figures })) : years
}

// Shares from Nasdaq's summary: the market value over the last close, both in
// the listing's currency, so the count holds whatever the figures' currency.
export function parseNasdaqShares(answer) {
  const marketValue = parseNasdaqMarketValue(answer)
  const close = Number(String(answer?.data?.summaryData?.PreviousClose?.value ?? '').replace(/[,$\s]/g, ''))
  return marketValue && Number.isFinite(close) && close > 0 ? Math.round(marketValue / close) : null
}

// Nasdaq does not split out one-time items, dividends paid or the shares at
// the year's end: each year takes Yahoo's for the fiscal year ending within a
// month (one-time items as its net income less its normalized income),
// amounts converted by the year's revenue ratio when Yahoo's currency differs
// (Toyota's are in yen). Nasdaq's other figures are kept as they are.
const MONTH_MS = 31 * 86_400_000
export function withOneTimeItems(years, yahoo) {
  if (!yahoo) return years
  return years.map((year) => {
    const twin = yahoo.years.find((other) => Math.abs(Date.parse(other.periodEnd) - Date.parse(year.periodEnd)) <= MONTH_MS)?.figures
    if (!twin) return year
    const { netIncome, revenue } = year.figures
    const rate = yahoo.currency === 'USD' ? 1 : revenue > 0 && twin.revenue > 0 ? revenue / twin.revenue : null
    const added = {}
    if (rate !== null && Number.isFinite(netIncome) && Number.isFinite(twin.netIncome) && Number.isFinite(twin.normalizedIncome)) added.normalizedIncome = netIncome - (twin.netIncome - twin.normalizedIncome) * rate
    if (rate !== null && Number.isFinite(twin.dividendsPaid)) added.dividendsPaid = twin.dividendsPaid * rate
    if (Number.isFinite(twin.sharesOutstanding)) added.sharesOutstanding = twin.sharesOutstanding
    return Object.keys(added).length ? { ...year, figures: { ...year.figures, ...added } } : year
  })
}

export function createFinancialsProvider(fetchImpl = fetch) {
  async function yahooYears(asset) {
    const end = Math.floor(Date.now() / 1000) + 86_400
    const start = end - 6 * 366 * 86_400
    const url = `https://query1.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/${encodeURIComponent(asset.provider_id)}?type=${Object.keys(YAHOO_TYPES).join(',')}&period1=${start}&period2=${end}`
    return parseYahooFinancials(await fetchJson(fetchImpl, YAHOO, url))
  }

  // { source, currency, years: [{ periodEnd, figures }], current: figures,
  // currentSource when the current figures come from elsewhere }
  async function lookup(asset) {
    const where = eventSource(asset)
    if (!where || asset.kind !== 'stock') return null
    if (where.source === 'tmx') {
      const query = `{ getQuoteBySymbol(symbol: ${JSON.stringify(where.ticker)}, locale: "en") { eps peRatio returnOnEquity totalDebtToEquity priceToBook MarketCap shareOutStanding totalSharesOutStanding currency } }`
      const answer = await fetchJson(fetchImpl, TMX, 'https://app-money.tmx.com/graphql', { ...AGENT, 'Content-Type': 'application/json' }, { method: 'POST', body: JSON.stringify({ query }) })
      if (Array.isArray(answer?.errors) && answer.errors.length && !answer.data) throw sourceError(TMX, 'did not understand the request')
      const quote = parseTmxQuote(answer)
      // Years from Yahoo with TMX's share count; without them, TMX's current
      // figures as they are. A Yahoo failure is tried again next month.
      const yahoo = await yahooYears(asset).catch(() => null)
      if (yahoo) {
        const shares = quote?.figures.shares
        return { source: 'yahoo', currency: yahoo.currency, years: yahoo.years, current: shares ? { shares } : {}, currentSource: 'tmx' }
      }
      return quote ? { source: 'tmx', currency: quote.currency ?? asset.currency, years: [], current: quote.figures } : null
    }
    const ticker = encodeURIComponent(where.ticker)
    const years = parseNasdaqFinancials(await fetchJson(fetchImpl, NASDAQ, `https://api.nasdaq.com/api/company/${ticker}/financials?frequency=1`, AGENT))
    const summary = () => fetchJson(fetchImpl, NASDAQ, `https://api.nasdaq.com/api/quote/${ticker}/summary?assetclass=stocks`, AGENT)
    if (years.length) {
      const marketValue = parseNasdaqMarketValue(await summary())
      const yahoo = await yahooYears(asset).catch(() => null)
      return { source: 'nasdaq', currency: 'USD', years: withOneTimeItems(years, yahoo), current: marketValue ? { marketValue } : {} }
    }
    const yahoo = await yahooYears(asset)
    if (!yahoo) return null
    // No share count is better than a wrong one: per-share figures are left out.
    const shares = parseNasdaqShares(await summary().catch(() => null))
    return { source: 'yahoo', currency: yahoo.currency, years: yahoo.years, current: shares ? { shares } : {}, currentSource: 'nasdaq' }
  }
  return { lookup }
}
