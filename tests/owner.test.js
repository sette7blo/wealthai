import assert from 'node:assert/strict'
import test from 'node:test'

import { parseNasdaqFinancials, parseNasdaqMarketValue, parseTmxQuote, thousands } from '../src/server/market-data/financials.js'
import { businessYears, currentFigures, marginOfSafety } from '../src/server/portfolio/owner.js'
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
    { periodEnd: '2025-12-31', figures: { revenue: 1000, netIncome: 100, equity: 500, longTermDebt: 200, operatingCashFlow: 150, capitalExpenditures: -50, stockIssuedOrBought: -20 } }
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
