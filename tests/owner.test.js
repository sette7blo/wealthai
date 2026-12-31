import assert from 'node:assert/strict'
import test from 'node:test'

import { createFinancialsProvider, withOneTimeItems, parseNasdaqFinancials, parseNasdaqMarketValue, parseNasdaqShares, parseTmxQuote, parseYahooFinancials, thousands, withoutRecurringItems } from '../src/server/market-data/financials.js'
import { businessYears, currentFigures, maintenanceSpending, marginOfSafety, marginRange, retainedEarnings, withLeases } from '../src/server/portfolio/owner.js'
import { fakeProviders, withApp } from './helpers/app.js'

const close = (a, b) => Math.abs(a - b) < 1e-9

test('Nasdaq tables and TMX quotes are read', () => {
  assert.equal(thousands('$716,924,000'), 716_924_000_000)
  assert.equal(thousands('-$2,722,000'), -2_722_000_000)
  assert.equal(thousands('--'), null)
  const table = (rows) => ({ headers: { value1: 'Period Ending:', value2: '12/31/2025', value3: '12/31/2024' }, rows: rows.map(([label, a, b]) => ({ value1: label, value2: a, value3: b })) })
  const years = parseNasdaqFinancials({ data: {
    incomeStatementTable: table([['Total Revenue', '$1,000', '$800'], ['Net Income', '$100', '-$10']]),
    balanceSheetTable: table([['Total Equity', '$500', '$400'], ['Long-Term Debt', '$200', '--']]),
    cashFlowTable: table([['Net Cash Flow-Operating', '$150', '$90'], ['Capital Expenditures', '-$50', '-$40'], ['Sale and Purchase of Stock', '-$20', '--']])
  } })
  assert.deepEqual(years[0], { periodEnd: '2025-12-31', figures: { revenue: 1e6, netIncome: 1e5, equity: 5e5, longTermDebt: 2e5, operatingCashFlow: 1.5e5, capitalExpenditures: -5e4, stockIssuedOrBought: -2e4 } })
  assert.deepEqual(parseNasdaqFinancials({ data: null }), [])
  assert.equal(parseNasdaqMarketValue({ data: { summaryData: { MarketCap: { value: '2,802,116,660,617' } } } }), 2802116660617)
  // Blanks are unknown, not 0: a company losing money has no P/E or ROE.
  assert.deepEqual(parseTmxQuote({ data: { getQuoteBySymbol: { eps: -5.5, peRatio: '', returnOnEquity: '', totalDebtToEquity: ' ', priceToBook: -0.08, currency: 'CAD' } } }).figures, { eps: -5.5, priceToBook: -0.08 })
  assert.deepEqual(parseTmxQuote({ data: { getQuoteBySymbol: { eps: 3.48, peRatio: 17.32, returnOnEquity: 12.7, totalDebtToEquity: 0.68, priceToBook: 2.08, MarketCap: 100389596925, shareOutStanding: 1651959798, currency: 'CAD' } } }),
    { currency: 'CAD', figures: { eps: 3.48, priceEarnings: 17.32, returnOnEquity: 0.127, debtToEquity: 0.68, priceToBook: 2.08, marketValue: 100389596925, shares: 1651959798 } })
})

const US = {
  source: 'nasdaq',
  currency: 'USD',
  years: [
    { periodEnd: '2024-12-31', figures: { revenue: 800, netIncome: -10, equity: 400, operatingCashFlow: 90, capitalExpenditures: -40 } },
    { periodEnd: '2025-12-31', figures: { revenue: 1000, netIncome: 100, equity: 500, longTermDebt: 200, operatingCashFlow: 150, capitalExpenditures: -50, depreciation: 30, workingCapitalChange: 20, stockIssuedOrBought: -20 } }
  ],
  current: { marketValue: 2000 }
}

test('ratios, owner earnings and per-share figures are hand-checked', () => {
  const [latest, before] = businessYears(US.years)
  assert.equal(latest.periodEnd, '2025-12-31')
  assert.ok(close(latest.returnOnEquity, 0.2) && close(latest.netMargin, 0.1) && close(latest.debtToEquity, 0.4))
  assert.equal(latest.ownerEarnings, 100)
  assert.equal(latest.boughtBack, 20)
  assert.equal(before.debtToEquity, null)
  assert.ok(close(before.returnOnEquity, -0.025))
  // 2000 of market value at 20 a share: 100 shares, 1 of earnings and owner earnings each.
  const now = currentFigures(US, 20)
  assert.ok(close(now.shares, 100) && close(now.eps, 1) && close(now.ownerEarningsPerShare, 1))
  assert.ok(close(now.priceEarnings, 20) && close(now.earningsYield, 0.05) && close(now.priceToBook, 4))
  assert.equal(now.epsWithoutOneTimeItems, false)
  assert.ok(close(marginOfSafety(25, 20), 0.2))
  assert.ok(close(marginOfSafety(16, 20), -0.25))
  assert.equal(marginOfSafety(null, 20), null)
})

test('the owner view shows figures, look-through earnings, the estimate and the thesis', () => {
  const calls = []
  const providers = fakeProviders({ calls, closes: { AAPL: [{ date: '2026-12-08', close: 20 }] }, financials: { AAPL: US } })
  return withApp({ providers }, async ({ ok, api, server }) => {
    const account = (await ok('POST', '/api/accounts', { name: 'Broker', currency: 'USD' })).account
    const aapl = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'AAPL' })).asset
    await ok('POST', '/api/transactions', { accountId: account.id, assetId: aapl.id, type: 'buy', date: '2026-01-05', quantity: 10, price: 15 })
    await server.refreshMarketData()
    await server.refreshMarketData()
    // Monthly: one lookup for two refreshes.
    assert.equal(calls.filter((call) => call.source === 'financials').length, 1)

    assert.equal((await api('PATCH', `/api/assets/${aapl.id}`, { valueEstimate: 0 })).status, 400)
    const saved = (await ok('PATCH', `/api/assets/${aapl.id}`, { valueEstimate: 25, thesis: 'Earns a high return on its equity.' })).asset
    assert.deepEqual([saved.valueEstimate, saved.thesis], [25, 'Earns a high return on its equity.'])
    assert.match(saved.valueEstimateDate, /^\d{4}-\d{2}-\d{2}$/)

    const view = await ok('GET', `/api/portfolio/assets/${aapl.id}/owner`)
    assert.equal(view.figures.source, 'nasdaq')
    // Two years, no dividend figures nor dividends on record: too few years
    // for the return on retained earnings; margins over both years.
    assert.deepEqual(view.figures.retainedEarnings, { value: null, reason: 'years', years: 0, noDividends: true })
    assert.ok(view.figures.margins.net && view.figures.margins.net.years === 2)
    assert.equal(view.figures.years.length, 2)
    assert.ok(close(view.figures.current.eps, 1))
    assert.ok(close(view.marginOfSafety, 0.2))
    assert.ok(close(view.lookThrough.earnings, 10))
    assert.equal(view.thesis, 'Earns a high return on its equity.')

    const look = await ok('GET', `/api/portfolio/look-through?account=${account.id}`)
    assert.ok(close(look.earningsBase, 10))
    assert.equal(look.covered, 1)
    // 10 shares at 20: 200 of value earning 10; the 2025 return on equity and debt.
    assert.ok(close(look.valueBase, 200) && close(look.earningsYield, 0.05))
    assert.ok(close(look.returnOnEquity, 0.2) && close(look.debtToEquity, 0.4))
    assert.equal(look.dividendsBase, 0)
    assert.equal(look.kept, 1)
    assert.ok(close(look.holdings[0].earningsYield, 0.05))
    assert.deepEqual(look.uncounted, [])

    const cleared = (await ok('PATCH', `/api/assets/${aapl.id}`, { valueEstimate: null, thesis: '' })).asset
    assert.deepEqual([cleared.valueEstimate, cleared.valueEstimateDate, cleared.thesis], [null, null, null])
    assert.equal((await api('GET', '/api/portfolio/assets/999/owner')).status, 404)
  })
})

test('a stock without figures says so; a failing source is reported and tried again', () => {
  const fail = new Set(['financials'])
  const providers = fakeProviders({ fail, closes: { AAPL: [{ date: '2026-12-08', close: 20 }] }, financials: { AAPL: US } })
  return withApp({ providers }, async ({ ok, server }) => {
    const account = (await ok('POST', '/api/accounts', { name: 'Broker', currency: 'USD' })).account
    const aapl = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'AAPL' })).asset
    await ok('POST', '/api/transactions', { accountId: account.id, assetId: aapl.id, type: 'buy', date: '2026-01-05', quantity: 10, price: 15 })
    const status = await server.refreshMarketData()
    assert.ok(status.errors.some((error) => error.symbol === 'AAPL' && /Nasdaq/.test(error.message)))
    assert.equal((await ok('GET', `/api/portfolio/assets/${aapl.id}/owner`)).figures, null)
    const without = await ok('GET', `/api/portfolio/look-through?account=${account.id}`)
    assert.equal(without.covered, 0)
    // Named, so the total is read for what it leaves out.
    assert.deepEqual(without.uncounted.map((entry) => [entry.symbol, entry.reason]), [['AAPL', 'noFigures']])
    fail.delete('financials')
    await server.refreshMarketData()
    assert.equal((await ok('GET', `/api/portfolio/assets/${aapl.id}/owner`)).figures.source, 'nasdaq')
  })
})

test('the look-through counts the dividends of the last year as paid out', () => {
  const dividends = { AAPL: [{ exDate: '2026-03-10', amount: 0.25, currency: 'USD' }, { exDate: '2025-03-10', amount: 9, currency: 'USD' }] }
  const providers = fakeProviders({ dividends, closes: { AAPL: [{ date: '2026-01-05', close: 15 }, { date: '2026-12-08', close: 20 }] }, financials: { AAPL: US } })
  return withApp({ providers }, async ({ ok, server }) => {
    const account = (await ok('POST', '/api/accounts', { name: 'Broker', currency: 'USD' })).account
    const aapl = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'AAPL' })).asset
    await ok('POST', '/api/transactions', { accountId: account.id, assetId: aapl.id, type: 'buy', date: '2026-01-05', quantity: 10, price: 15 })
    await server.refreshMarketData()
    const look = await ok('GET', `/api/portfolio/look-through?account=${account.id}`)
    // 0.25 a share in the last year on 10 shares, of 10 earned: a quarter paid out.
    assert.ok(close(look.dividendsBase, 2.5))
    assert.ok(close(look.kept, 0.75))
  })
})

const point = (date, raw, currencyCode = 'CAD', periodType = '12M') => ({ asOfDate: date, periodType, currencyCode, reportedValue: { raw } })
const series = (type, points) => ({ meta: { type: [type] }, timestamp: points.map(() => 0), [type]: points })
const YAHOO_TRZ = { timeseries: { result: [
  series('annualOperatingRevenue', [point('2024-10-31', 3.28e9), point('2025-10-31', 3.40e9)]),
  series('annualNetIncomeCommonStockholders', [point('2024-10-31', -1.2e8), point('2025-10-31', 2.42e8)]),
  series('annualNormalizedIncome', [point('2025-10-31', -9.6e7)]),
  series('annualStockholdersEquity', [point('2024-10-31', -8.89e8), point('2025-10-31', -6.45055e8), null]),
  series('annualLongTermDebt', [point('2025-10-31', 1.37e9)]),
  series('annualCapitalExpenditure', [point('2025-10-31', -7e7)]),
  series('annualIssuanceOfCapitalStock', [point('2025-10-31', 2e6)]),
  series('annualRepurchaseOfCapitalStock', [point('2025-10-31', -5e6)]),
  series('annualTotalRevenue', []),
  { meta: { type: ['annualTotalAssets'] } }
] } }

test('a TSX share count covers every class of shares', () => {
  const quote = (extra) => parseTmxQuote({ data: { getQuoteBySymbol: { shareOutStanding: 88150138, currency: 'USD', ...extra } } }).figures.shares
  assert.equal(quote({ totalSharesOutStanding: 99175145 }), 99175145)
  // A total below the class's (an older count) or none leaves the class's.
  assert.equal(quote({ totalSharesOutStanding: 88000000 }), 88150138)
  assert.equal(quote({ totalSharesOutStanding: null }), 88150138)
  assert.equal(quote({}), 88150138)
})

test('Yahoo yearly figures are read in one currency, and Nasdaq gives a share count', () => {
  const read = parseYahooFinancials(YAHOO_TRZ)
  assert.equal(read.currency, 'CAD')
  assert.deepEqual(read.years.map((year) => year.periodEnd), ['2024-10-31', '2025-10-31'])
  assert.deepEqual(read.years[1].figures, { netIncome: 2.42e8, normalizedIncome: -9.6e7, equity: -6.45055e8, longTermDebt: 1.37e9, capitalExpenditures: -7e7, revenue: 3.40e9, stockIssuedOrBought: -3e6 })
  // The total revenue wins over the operating one when both are given.
  const both = parseYahooFinancials({ timeseries: { result: [series('annualOperatingRevenue', [point('2025-12-31', 5)]), series('annualTotalRevenue', [point('2025-12-31', 7)])] } })
  assert.equal(both.years[0].figures.revenue, 7)
  // The common stock's net issuance wins over all capital stock's.
  const common = parseYahooFinancials({ timeseries: { result: [series('annualRepurchaseOfCapitalStock', [point('2025-10-31', -16265000)]), series('annualNetCommonStockIssuance', [point('2025-10-31', 1927000)])] } })
  assert.equal(common.years[0].figures.stockIssuedOrBought, 1927000)
  // Quarters are not years; two currencies are not used; nothing is null.
  assert.equal(parseYahooFinancials({ timeseries: { result: [series('annualNetIncomeCommonStockholders', [point('2025-12-31', 1, 'CAD', '3M')])] } }), null)
  assert.equal(parseYahooFinancials({ timeseries: { result: [series('annualNetIncomeCommonStockholders', [point('2024-12-31', 1, 'CAD'), point('2025-12-31', 1, 'USD')])] } }), null)
  assert.equal(parseYahooFinancials({ timeseries: { result: [] } }), null)
  assert.equal(parseYahooFinancials(null), null)
  assert.equal(parseNasdaqShares({ data: { summaryData: { MarketCap: { value: '65,252,412,021' }, PreviousClose: { value: '$37.96' } } } }), Math.round(65252412021 / 37.96))
  assert.equal(parseNasdaqShares({ data: { summaryData: { MarketCap: { value: '65,252,412,021' } } } }), null)
  assert.equal(parseNasdaqShares(null), null)
})

function routedFetch(routes) {
  const asked = []
  const fetchImpl = async (url, init = {}) => {
    asked.push(url)
    const route = routes.find(([pattern]) => pattern.test(url))
    if (!route) return new Response('{}', { status: 404 })
    const body = typeof route[1] === 'function' ? route[1](url, init) : route[1]
    return body instanceof Response ? body : new Response(JSON.stringify(body), { status: 200 })
  }
  return { fetchImpl, asked }
}

test('the provider takes years from Yahoo when Nasdaq or TMX have none, never its share count', async () => {
  const tmxQuote = { data: { getQuoteBySymbol: { eps: -5.5, priceToBook: -0.08, MarketCap: 68696635, shareOutStanding: 41383515, currency: 'CAD' } } }
  const trz = { kind: 'stock', provider: 'yahoo', provider_id: 'TRZ.TO', currency: 'CAD' }
  const tsx = routedFetch([[/tmx\.com/, tmxQuote], [/fundamentals-timeseries\/v1\/finance\/timeseries\/TRZ\.TO\?/, YAHOO_TRZ]])
  const found = await createFinancialsProvider(tsx.fetchImpl).lookup(trz)
  assert.equal(found.source, 'yahoo')
  assert.equal(found.currentSource, 'tmx')
  assert.equal(found.currency, 'CAD')
  assert.equal(found.years.length, 2)
  assert.deepEqual(found.current, { shares: 41383515 })

  // Yahoo down: TMX's current figures as before.
  const down = routedFetch([[/tmx\.com/, tmxQuote], [/yahoo/, () => new Response('', { status: 500 })]])
  const tmxOnly = await createFinancialsProvider(down.fetchImpl).lookup(trz)
  assert.equal(tmxOnly.source, 'tmx')
  assert.deepEqual(tmxOnly.years, [])
  assert.equal(tmxOnly.current.eps, -5.5)

  // A US listing Nasdaq has no years for: Yahoo's, with Nasdaq's share count.
  const mfc = { kind: 'stock', provider: 'yahoo', provider_id: 'MFC', currency: 'USD' }
  const us = routedFetch([
    [/nasdaq\.com\/api\/company\/MFC\/financials/, { data: null }],
    [/nasdaq\.com\/api\/quote\/MFC\/summary/, { data: { summaryData: { MarketCap: { value: '1,000' }, PreviousClose: { value: '$4.00' } } } }],
    [/timeseries\/MFC\?/, YAHOO_TRZ]
  ])
  const fromYahoo = await createFinancialsProvider(us.fetchImpl).lookup(mfc)
  assert.equal(fromYahoo.source, 'yahoo')
  assert.equal(fromYahoo.currentSource, 'nasdaq')
  assert.deepEqual(fromYahoo.current, { shares: 250 })

  // Without a Nasdaq quote (an OTC ADR), no share count rather than Yahoo's.
  const adr = routedFetch([[/nasdaq\.com\/api\/company/, { data: null }], [/nasdaq\.com\/api\/quote/, { data: null }], [/timeseries/, YAHOO_TRZ]])
  const lnvgy = await createFinancialsProvider(adr.fetchImpl).lookup({ ...mfc, provider_id: 'LNVGY' })
  assert.deepEqual(lnvgy.current, {})

  // Nasdaq's years stay first; Yahoo gives only their one-time items, and
  // failing, leaves them as they are.
  const nasdaqYears = { data: { incomeStatementTable: { headers: { value1: 'Period Ending:', value2: '12/31/2025' }, rows: [{ value1: 'Net Income', value2: '$100' }] } } }
  const yahooUsd = { timeseries: { result: [series('annualNetIncomeCommonStockholders', [point('2025-12-31', 2e5, 'USD')]), series('annualNormalizedIncome', [point('2025-12-31', 1.5e5, 'USD')])] } }
  const first = routedFetch([[/financials/, nasdaqYears], [/summary/, { data: { summaryData: { MarketCap: { value: '2,000' } } } }], [/yahoo/, yahooUsd]])
  const amzn = await createFinancialsProvider(first.fetchImpl).lookup({ ...mfc, provider_id: 'AMZN' })
  assert.equal(amzn.source, 'nasdaq')
  assert.deepEqual(amzn.current, { marketValue: 2000 })
  assert.deepEqual(amzn.years[0].figures, { netIncome: 100000, normalizedIncome: 50000 })
  const yahooDown = routedFetch([[/financials/, nasdaqYears], [/summary/, { data: { summaryData: { MarketCap: { value: '2,000' } } } }], [/yahoo/, () => new Response('', { status: 429 })]])
  assert.deepEqual((await createFinancialsProvider(yahooDown.fetchImpl).lookup({ ...mfc, provider_id: 'AMZN' })).years[0].figures, { netIncome: 100000 })
})

test('one-time items join Nasdaq years by fiscal year, converted by the revenue ratio', () => {
  // Toyota-like: Nasdaq in USD, Yahoo in yen at 150 to the dollar.
  const nasdaq = [
    { periodEnd: '2026-03-31', figures: { revenue: 300, netIncome: 25 } },
    { periodEnd: '2025-03-31', figures: { revenue: 320, netIncome: 32 } },
    { periodEnd: '2024-03-31', figures: { netIncome: 30 } }
  ]
  const yahoo = { currency: 'JPY', years: [
    { periodEnd: '2026-03-31', figures: { revenue: 45000, netIncome: 3750, normalizedIncome: 3300 } },
    { periodEnd: '2025-02-28', figures: { revenue: 48000, netIncome: 4800 } },
    { periodEnd: '2024-03-31', figures: { revenue: 45000, netIncome: 4500, normalizedIncome: 4400 } }
  ] }
  const [latest, before, oldest] = withOneTimeItems(nasdaq, yahoo)
  assert.ok(close(latest.figures.normalizedIncome, 22))
  // No normalized income that year, or no revenue to convert by: unchanged.
  assert.equal(before.figures.normalizedIncome, undefined)
  assert.equal(oldest.figures.normalizedIncome, undefined)
  // A fiscal year two months off is another year.
  assert.equal(withOneTimeItems([{ periodEnd: '2025-12-31', figures: { netIncome: 10 } }], { currency: 'USD', years: [{ periodEnd: '2025-10-31', figures: { netIncome: 9, normalizedIncome: 5 } }] })[0].figures.normalizedIncome, undefined)
  assert.equal(withOneTimeItems(nasdaq, null), nasdaq)
  // Dividends paid and the shares at the year's end come from Yahoo too:
  // dividends converted like one-time items, shares as they are.
  const paid = withOneTimeItems(nasdaq, { currency: 'JPY', years: [{ periodEnd: '2026-03-31', figures: { revenue: 45000, dividendsPaid: -1500, sharesOutstanding: 13e9 } }] })[0].figures
  assert.ok(close(paid.dividendsPaid, -10))
  assert.equal(paid.sharesOutstanding, 13e9)
  assert.equal(paid.normalizedIncome, undefined)
})

test('Yahoo gives dividends paid and the shares at the year\'s end', () => {
  const series = (type, points) => ({ meta: { type: [type] }, [type]: points })
  const point = (asOfDate, raw) => ({ asOfDate, periodType: '12M', currencyCode: 'USD', reportedValue: { raw } })
  const read = parseYahooFinancials({ timeseries: { result: [series('annualCashDividendsPaid', [point('2025-12-31', -8779e6)]), series('annualOrdinarySharesNumber', [point('2025-12-31', 4.3e9)])] } })
  assert.deepEqual(read.years[0].figures, { dividendsPaid: -8779e6, sharesOutstanding: 4.3e9 })
  const [year] = businessYears([{ periodEnd: '2025-12-31', figures: { ...read.years[0].figures, netIncome: 1e9, revenue: 5e9 } }])
  assert.equal(year.dividendsPaid, 8779e6)
  assert.equal(year.sharesOutstanding, 4.3e9)
})

test('return on retained earnings: growth in earnings per share over what was kept', () => {
  // Newest first: 100 shares; earnings 10, 13, 16, 20 a year; dividends 4 a year.
  const years = (incomes, { dividends = 400, shares = 100, oldestShares = shares } = {}) => incomes.map((income, index) => ({
    periodEnd: `${2025 - index}-12-31`, netIncome: income * 100, normalizedIncome: null, dividendsPaid: dividends, sharesOutstanding: index === incomes.length - 1 ? oldestShares : shares
  }))
  // Earnings per share 10 to 20; kept 6 + 9 + 12 = 27 (the newest year's is not yet at work).
  const kept = retainedEarnings(years([20, 16, 13, 10]))
  assert.ok(close(kept.value, 10 / 27))
  assert.deepEqual({ ...kept, value: undefined }, { value: undefined, growth: 10, kept: 27, from: '2022-12-31', to: '2025-12-31', years: 4, noDividends: false })
  // Buybacks raise earnings per share: 125 shares in the oldest year.
  assert.ok(retainedEarnings(years([20, 16, 13, 10], { oldestShares: 125 })).growth > 10)
  // Unknown: fewer than three years, a loss in the oldest, nothing kept.
  assert.deepEqual(retainedEarnings(years([20, 16])), { value: null, reason: 'years', years: 2, noDividends: false })
  assert.equal(retainedEarnings(years([20, 16, -5])).reason, 'loss')
  assert.equal(retainedEarnings(years([20, 3, 4], { dividends: 600 })).reason, 'kept')
  // A year without a dividend figure stops the run, unless it paid none.
  const unknownPaid = years([20, 16, 13, 10]).map((year) => ({ ...year, dividendsPaid: null }))
  assert.equal(retainedEarnings(unknownPaid).reason, 'years')
  const none = retainedEarnings(unknownPaid, { paysNone: true })
  assert.ok(close(none.value, 10 / (16 + 13 + 10)))
  assert.equal(none.noDividends, true)
  // Without shares, unknown.
  assert.equal(retainedEarnings(years([20, 16, 13]).map((year) => ({ ...year, sharesOutstanding: null }))).reason, 'years')
})

test('margin steadiness: the highest and lowest gross and net margins', () => {
  const range = marginRange([{ grossMargin: 0.46, netMargin: 0.29 }, { grossMargin: 0.38, netMargin: 0.18 }, { grossMargin: 0.43, netMargin: null }])
  assert.deepEqual(range, { gross: { high: 0.46, low: 0.38, years: 3 }, net: { high: 0.29, low: 0.18, years: 2 } })
  assert.deepEqual(marginRange([{ grossMargin: 0.4, netMargin: null }]), { gross: null, net: null })
})

test('years from Yahoo show with the share count from TMX', () => {
  const figures = { ...US, source: 'yahoo', currentSource: 'tmx', currency: 'CAD', current: { shares: 100 } }
  const providers = fakeProviders({ closes: { 'MFC.TO': [{ date: '2026-12-08', close: 2 }] }, financials: { 'MFC.TO': figures } })
  return withApp({ providers }, async ({ ok, server }) => {
    const trz = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'MFC.TO' })).asset
    await ok('PATCH', `/api/assets/${trz.id}`, { watched: true })
    await server.refreshMarketData()
    const view = await ok('GET', `/api/portfolio/assets/${trz.id}/owner`)
    assert.equal(view.figures.source, 'yahoo')
    assert.equal(view.figures.currentSource, 'tmx')
    assert.equal(view.figures.years.length, 2)
    assert.equal(view.figures.current.shares, 100)
    assert.ok(close(view.figures.current.eps, 1))
  })
})

test('ratios leave out one-time items, empty years go, price to book needs equity above zero', () => {
  // BCE-like: 6305 reported with a one-time gain, 3175 without it, on 23000 of equity and 24500 of revenue.
  const years = [
    { periodEnd: '2021-12-31', figures: { stockIssuedOrBought: -260 } },
    { periodEnd: '2024-12-31', figures: { revenue: 24400, netIncome: 160, equity: 16000 } },
    { periodEnd: '2025-12-31', figures: { revenue: 24500, netIncome: 6305, normalizedIncome: 3175, equity: 23000 } }
  ]
  const [latest, before, ...rest] = businessYears(years)
  assert.equal(rest.length, 0)
  assert.ok(close(latest.returnOnEquity, 3175 / 23000) && close(latest.netMargin, 3175 / 24500))
  assert.ok(close(before.returnOnEquity, 0.01))
  // Transat-like equity below zero: no price to book, from the years or a source.
  const owing = [{ periodEnd: '2025-10-31', figures: { netIncome: 242, equity: -645 } }]
  assert.equal(currentFigures({ source: 'yahoo', years: owing, current: { shares: 40 } }, 2).priceToBook, null)
  assert.equal(currentFigures({ source: 'tmx', years: [], current: { shares: 40, priceToBook: -0.11 } }, 2).priceToBook, null)
  assert.ok(close(currentFigures({ source: 'yahoo', years: [{ periodEnd: '2025-12-31', figures: { equity: 80 } }], current: { shares: 40 } }, 2).priceToBook, 1))
})

test('earnings per share leave out one-time items when the year gives income without them', () => {
  // Transat-like: 242 reported with a one-time gain, -96 without it, 100 shares at 2.
  const years = [
    { periodEnd: '2024-10-31', figures: { netIncome: -120, normalizedIncome: -110 } },
    { periodEnd: '2025-10-31', figures: { netIncome: 242, normalizedIncome: -96, equity: -645 } }
  ]
  const [latest] = businessYears(years)
  assert.equal(latest.netIncome, 242)
  assert.equal(latest.normalizedIncome, -96)
  const now = currentFigures({ source: 'yahoo', years, current: { shares: 100 } }, 2)
  assert.ok(close(now.eps, -0.96) && close(now.earningsYield, -0.48))
  assert.equal(now.priceEarnings, null)
  assert.equal(now.epsWithoutOneTimeItems, true)
  // Without it, reported net income as before; a source's own figure wins.
  const reported = currentFigures({ source: 'yahoo', years: [{ periodEnd: '2025-10-31', figures: { netIncome: 242 } }], current: { shares: 100 } }, 2)
  assert.ok(close(reported.eps, 2.42))
  assert.equal(reported.epsWithoutOneTimeItems, false)
  const tmx = currentFigures({ source: 'tmx', years, current: { shares: 100, eps: -5.5 } }, 2)
  assert.equal(tmx.eps, -5.5)
  assert.equal(tmx.epsWithoutOneTimeItems, false)
  // No share count: no earnings per share, so nothing is said about it.
  assert.equal(currentFigures({ source: 'yahoo', years, current: {} }, 2).epsWithoutOneTimeItems, false)
})

test('owner earnings subtract only the spending to maintain the business', () => {
  const year = (periodEnd, revenue, plant, capex, depreciation) => ({ periodEnd, figures: { revenue, netIncome: 10, equity: 100, plantAndEquipment: plant, operatingCashFlow: 200, capitalExpenditures: -capex, depreciation, workingCapitalChange: -5 } })
  // Plant per dollar of sales: 0.5 every year. 2025 grew 100: 50 to grow, 70 to maintain.
  const [grew, fell, oldest] = businessYears([year('2023-12-31', 400, 200, 60, 40), year('2024-12-31', 300, 150, 60, 40), year('2025-12-31', 400, 200, 120, 30)])
  assert.ok(close(grew.maintenanceSpending, 70) && close(grew.ownerEarnings, -35))
  // Sales fell: all of it maintains the business.
  assert.equal(fell.maintenanceSpending, 60)
  // The oldest year has no year before: unknown, not all of it beside estimates.
  assert.equal(oldest.maintenanceSpending, null)
  assert.equal(oldest.ownerEarnings, null)
  // Growth beyond all spending: depreciation is the floor.
  const [floor] = businessYears([year('2024-12-31', 100, 50, 60, 40), year('2025-12-31', 400, 200, 60, 25)])
  assert.ok(close(floor.maintenanceSpending, 25))
  // Depreciation above capital spending: never more than was spent.
  assert.equal(maintenanceSpending({ revenue: 400, capitalExpenditures: -10, depreciation: 50 }, { revenue: 100 }, 0.5), 10)
  // No plant figures: all capital spending, as before.
  assert.equal(maintenanceSpending({ revenue: 400, capitalExpenditures: -90 }, { revenue: 100 }, null), 90)
  assert.equal(maintenanceSpending({ revenue: 400 }, { revenue: 100 }, 0.5), null)
  // No depreciation: no floor, so unknown.
  assert.equal(maintenanceSpending({ revenue: 400, capitalExpenditures: -90 }, { revenue: 100 }, 0.5), null)
})

test('plant and depreciation are read from both sources', () => {
  const table = (rows) => ({ headers: { value1: 'Period Ending:', value2: '12/31/2025' }, rows: rows.map(([label, a]) => ({ value1: label, value2: a })) })
  const [nasdaq] = parseNasdaqFinancials({ data: {
    incomeStatementTable: table([['Total Revenue', '$1,000']]),
    balanceSheetTable: table([['Fixed Assets', '$443']]),
    cashFlowTable: table([['Depreciation', '$65']])
  } })
  assert.deepEqual(nasdaq.figures, { revenue: 1e6, plantAndEquipment: 4.43e5, depreciation: 6.5e4 })
  const point = (raw) => [{ asOfDate: '2025-12-31', periodType: '12M', currencyCode: 'USD', reportedValue: { raw } }]
  const yahoo = parseYahooFinancials({ timeseries: { result: [
    { meta: { type: ['annualNetPPE'] }, annualNetPPE: point(443) },
    { meta: { type: ['annualReconciledDepreciation'] }, annualReconciledDepreciation: point(65) }
  ] } })
  assert.deepEqual(yahoo.years[0].figures, { plantAndEquipment: 443, depreciation: 65 })
})

test('gross profit, operating earnings, interest and tax are read from both sources', () => {
  const table = (rows) => ({ headers: { value1: 'Period Ending:', value2: '12/31/2025' }, rows: rows.map(([label, a]) => ({ value1: label, value2: a })) })
  const [nasdaq] = parseNasdaqFinancials({ data: {
    incomeStatementTable: table([['Total Revenue', '$1,000'], ['Gross Profit', '$400'], ['Earnings Before Interest and Tax', '$300'], ['Interest Expense', '$10'], ['Earnings Before Tax', '$290'], ['Income Tax', '$70']]),
    balanceSheetTable: table([]),
    cashFlowTable: table([])
  } })
  assert.deepEqual(nasdaq.figures, { revenue: 1e6, grossProfit: 4e5, operatingEarnings: 3e5, interestExpense: 1e4, pretaxIncome: 2.9e5, incomeTax: 7e4 })
  const point = (raw) => [{ asOfDate: '2025-12-31', periodType: '12M', currencyCode: 'USD', reportedValue: { raw } }]
  const series = (type, raw) => ({ meta: { type: [type] }, [type]: point(raw) })
  const yahoo = parseYahooFinancials({ timeseries: { result: [series('annualGrossProfit', 400), series('annualEBIT', 300), series('annualInterestExpense', 10), series('annualPretaxIncome', 290), series('annualTaxProvision', 70)] } })
  assert.deepEqual(yahoo.years[0].figures, { grossProfit: 400, operatingEarnings: 300, interestExpense: 10, pretaxIncome: 290, incomeTax: 70 })
})

test('owner earnings by the guide: income + depreciation - maintenance +/- working capital', () => {
  const one = (figures) => businessYears([{ periodEnd: '2025-12-31', figures: { revenue: 1000, netIncome: 100, equity: 500, capitalExpenditures: -50, depreciation: 30, workingCapitalChange: 20, ...figures } }])[0]
  // No plant figures: all capital spending maintains it. 100 + 30 - 50 + 20.
  assert.equal(one({}).ownerEarnings, 100)
  // Income before one-time items, not net income; cash tied up is taken off.
  assert.equal(one({ normalizedIncome: 80, workingCapitalChange: -40 }).ownerEarnings, 20)
  // Stock-based pay is already in income: cash from operations is not used.
  assert.equal(one({ operatingCashFlow: 999 }).ownerEarnings, 100)
  // Without depreciation or the change in working capital: unknown.
  assert.equal(one({ depreciation: undefined }).ownerEarnings, null)
  assert.equal(one({ workingCapitalChange: undefined }).ownerEarnings, null)
})

test('Nasdaq\'s working capital rows add up to one change', () => {
  const table = (rows) => ({ headers: { value1: 'Period Ending:', value2: '12/31/2025' }, rows: rows.map(([label, a]) => ({ value1: label, value2: a })) })
  const [year] = parseNasdaqFinancials({ data: {
    incomeStatementTable: table([['Total Revenue', '$1,000']]),
    balanceSheetTable: table([]),
    cashFlowTable: table([['Accounts Receivable', '-$30'], ['Changes in Inventories', '--'], ['Other Operating Activities', '$5'], ['Liabilities', '$45'], ['Net Income Adjustments', '$99']])
  } })
  assert.equal(year.figures.workingCapitalChange, 20000)
  const point = (raw) => [{ asOfDate: '2025-12-31', periodType: '12M', currencyCode: 'USD', reportedValue: { raw } }]
  assert.equal(parseYahooFinancials({ timeseries: { result: [{ meta: { type: ['annualChangeInWorkingCapital'] }, annualChangeInWorkingCapital: point(-20) }] } }).years[0].figures.workingCapitalChange, -20)
})

test('an IFRS reporter\'s lease principal comes off owner earnings; a US company\'s does not', () => {
  const figures = { source: 'yahoo', currency: 'CAD', years: [
    { periodEnd: '2025-12-31', figures: { revenue: 1000, netIncome: 100, equity: 500, capitalExpenditures: -50, depreciation: 80, workingCapitalChange: 0, leasesDue: 30 } },
    { periodEnd: '2024-12-31', figures: { revenue: 1000, netIncome: 100, equity: 500, capitalExpenditures: -50, depreciation: 80, workingCapitalChange: 0, leasesDue: 25 } }
  ] }
  // Outside the US: the principal due at the year's start (the year before's 25);
  // the oldest year shown, with none before, its own (25).
  const [last, first] = businessYears(withLeases(figures, 'Canada').years)
  assert.deepEqual([last.leasePayments, last.ownerEarnings], [25, 100 + 80 - 50 - 25])
  assert.deepEqual([first.leasePayments, first.ownerEarnings], [25, 100 + 80 - 50 - 25])
  // US GAAP: rent is already a cost; an unknown country is not guessed.
  for (const country of ['United States', null]) {
    const [us] = businessYears(withLeases(figures, country).years)
    assert.deepEqual([us.leasePayments, us.ownerEarnings], [null, 130])
  }
  // Read from Yahoo's current lease obligation.
  const point = (raw) => [{ asOfDate: '2025-12-31', periodType: '12M', currencyCode: 'CAD', reportedValue: { raw } }]
  assert.equal(parseYahooFinancials({ timeseries: { result: [{ meta: { type: ['annualCurrentCapitalLeaseObligation'] }, annualCurrentCapitalLeaseObligation: point(177) }] } }).years[0].figures.leasesDue, 177)
})

test('figures without a share count are asked for again the next day, others monthly', () => {
  const calls = []
  const year = { periodEnd: '2025-12-31', figures: { revenue: 100, netIncome: 10, equity: 50 } }
  const providers = fakeProviders({ calls, closes: { AAPL: [{ date: '2026-12-08', close: 20 }], TM: [{ date: '2026-12-08', close: 20 }] },
    financials: { AAPL: { source: 'nasdaq', currency: 'USD', years: [year], current: { marketValue: 2000 } }, TM: { source: 'nasdaq', currency: 'USD', years: [year], current: {} } } })
  let day = '2026-12-08'
  return withApp({ providers, today: () => day }, async ({ ok, server }) => {
    for (const providerId of ['AAPL', 'TM']) await ok('PATCH', `/api/assets/${(await ok('POST', '/api/assets', { provider: 'yahoo', providerId })).asset.id}`, { watched: true })
    const asked = async () => { calls.length = 0; await server.refreshMarketData(); return calls.filter((call) => call.source === 'financials').map((call) => call.id).sort() }
    // Watching a stock fetches its figures; the same day, nothing more.
    await server.refreshMarketData()
    assert.deepEqual([...new Set(calls.filter((call) => call.source === 'financials').map((call) => call.id))].sort(), ['AAPL', 'TM'])
    assert.deepEqual(await asked(), [])
    day = '2026-12-09'
    assert.deepEqual(await asked(), ['TM'])
  })
})

test('one-time items that move income the same way every year are not one-time', () => {
  const years = (pairs) => pairs.map(([netIncome, normalizedIncome], i) => ({ periodEnd: `202${i}-12-31`, figures: { netIncome, normalizedIncome } }))
  // Enel: Yahoo takes "one-time" gains off every year.
  const enel = withoutRecurringItems(years([[1682, -22038], [3438, -1], [7016, 2702], [4225, 590]]))
  assert.ok(enel.every((year) => !('normalizedIncome' in year.figures) && year.figures.netIncome > 0))
  // Charges every year, a quarter or more: costs of the business.
  assert.ok(withoutRecurringItems(years([[-1531, -755], [-8309, -4268], [-41965, -6157]])).every((year) => !('normalizedIncome' in year.figures)))
  // Transat: one gain on debt, the other years close. Disney: two years of
  // charges, then small. Two years only: not enough to tell. All kept.
  for (const pairs of [[[-445, -391], [-25, -16], [-114, -120], [242, -96]], [[2354, 5073], [4972, 7714], [5200, 5460], [12000, 13300]], [[100, 10], [100, 10]]]) {
    assert.deepEqual(withoutRecurringItems(years(pairs)), years(pairs))
  }
  // Through the Yahoo parser.
  const point = (raw, year) => ({ asOfDate: `${year}-12-31`, periodType: '12M', currencyCode: 'EUR', reportedValue: { raw } })
  const series = (type, values) => ({ meta: { type: [type] }, [type]: values.map((raw, i) => point(raw, 2022 + i)) })
  const parsed = parseYahooFinancials({ timeseries: { result: [series('annualNetIncomeCommonStockholders', [1682, 3438, 7016, 4225]), series('annualNormalizedIncome', [-22038, -1, 2702, 590])] } })
  assert.ok(parsed.years.every((year) => year.figures.normalizedIncome === undefined))
})

test('a US share count is taken at the price of its day, and again when the price moves far', () => {
  const closes = { AAPL: [{ date: '2026-12-07', close: 20 }] }
  const figures = { source: 'nasdaq', currency: 'USD', years: [{ periodEnd: '2026-09-30', figures: { revenue: 1000, netIncome: 200, equity: 500 } }], current: { marketValue: 2000 } }
  const providers = fakeProviders({ closes, financials: { AAPL: figures } })
  let asked = 0
  const lookup = providers.financials.lookup
  providers.financials.lookup = async (asset) => { asked += 1; return structuredClone(await lookup(asset)) }
  return withApp({ providers }, async ({ ok, server, db }) => {
    const { asset } = await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'AAPL' })
    await ok('PATCH', `/api/assets/${asset.id}`, { watched: true })
    const now = async () => {
      await server.refreshMarketData()
      return (await ok('GET', `/api/portfolio/assets/${asset.id}/owner`)).figures.current
    }
    assert.equal((await now()).shares, 100)
    const before = asked
    // The price rises by a quarter: the count, and so the earnings per share, stay.
    closes.AAPL.push({ date: '2026-12-08', close: 25 })
    const later = await now()
    assert.equal(later.shares, 100)
    assert.equal(later.eps, 2)
    assert.equal(later.priceEarnings, 12.5)
    assert.equal(asked, before)
    // Split ten for one: asked again at once, with ten times the shares.
    closes.AAPL[1].close = 2
    assert.equal((await now()).shares, 1000)
    assert.equal(asked, before + 1)
    // Figures kept by an earlier version have no count: taken at the next update.
    db.exec("DELETE FROM asset_financials WHERE period_end = 'current' AND field = 'shares'")
    assert.equal((await now()).shares, 1000)
    assert.equal(asked, before + 2)
    await now()
    assert.equal(asked, before + 2)
  })
})
