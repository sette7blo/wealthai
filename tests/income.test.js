import assert from 'node:assert/strict'
import test from 'node:test'

import { cadence, coveredExDates, paidPerUnit, suggestions, trailing, unitsBefore, upcoming } from '../src/server/income/dividends.js'
import { parseEarningsDate, parseEarningsDay, parseNasdaqDividends, parseTmx, eventSource, usDate } from '../src/server/market-data/events.js'
import { parseChart } from '../src/server/market-data/yahoo.js'
import { fakeProviders, withApp } from './helpers/app.js'

const quarterly = (amount, dates, source = 'yahoo') => dates.map((exDate) => ({ exDate, payDate: null, amount, currency: 'USD', source }))

test('units on an ex-date count trades before it, and splits', () => {
  const rows = [
    { type: 'buy', date: '2026-01-05', quantity: 10 },
    { type: 'split', date: '2026-03-01', quantity: 2 },
    { type: 'sell', date: '2026-05-11', quantity: 5 }
  ]
  assert.equal(unitsBefore(rows, '2026-01-05'), 0)
  assert.equal(unitsBefore(rows, '2026-02-09'), 10)
  assert.equal(unitsBefore(rows, '2026-05-11'), 20)
  assert.equal(unitsBefore(rows, '2026-05-12'), 15)
})

test('a Yahoo amount is scaled by the splits since; an exchange amount is not', () => {
  const rows = [{ type: 'split', date: '2026-03-01', quantity: 4 }]
  assert.equal(paidPerUnit({ exDate: '2026-02-09', amount: 0.25, source: 'yahoo' }, rows), 1)
  assert.equal(paidPerUnit({ exDate: '2026-05-09', amount: 0.25, source: 'yahoo' }, rows), 0.25)
  assert.equal(paidPerUnit({ exDate: '2026-02-09', amount: 0.25, source: 'tmx' }, rows), 0.25)
})

test('a recorded dividend covers the latest ex-date before it, also for monthly payers', () => {
  const monthly = ['2026-01-15', '2026-02-13', '2026-03-16'].map((exDate) => ({ exDate, payDate: null, amount: 1 }))
  assert.deepEqual([...coveredExDates(monthly, [{ date: '2026-02-20' }])], ['2026-02-13'])
  assert.deepEqual([...coveredExDates(monthly, [{ date: '2026-01-10' }])], [])
})

test('cadence finds the frequency and stops when payments stop', () => {
  const events = quarterly(0.25, ['2025-11-10', '2026-02-09', '2026-05-11', '2026-08-11', '2026-11-10'])
  events[4].payDate = '2026-11-13'
  const rhythm = cadence(events, '2026-12-08')
  assert.equal(rhythm.perYear, 4)
  assert.equal(rhythm.payLag, 3)
  assert.equal(cadence(events, '2027-08-01'), null)
  assert.ok(Math.abs(trailing(events, '2026-12-08') - 1) < 1e-9)
  const next = upcoming(events, '2026-12-08', '2027-06-30')
  assert.deepEqual(next.map((event) => [event.exDate, event.payDate, event.estimated]), [['2027-02-09', '2027-02-12', true], ['2027-05-11', '2027-05-14', true]])
})

test('suggestions skip covered, dismissed, unpaid and unheld ex-dates', () => {
  const transactions = [
    { account_id: 1, asset_id: 7, type: 'buy', date: '2026-01-05', quantity: 10, amount: 0, fee: 0 },
    { account_id: 1, asset_id: 7, type: 'dividend', date: '2026-02-12', quantity: 0, amount: 2.5, fee: 0.5 }
  ]
  const events = new Map([[7, [
    ...quarterly(0.25, ['2025-11-10', '2026-02-09', '2026-05-11', '2026-08-11']),
    { exDate: '2026-11-10', payDate: '2026-12-15', amount: 0.25, currency: 'USD', source: 'nasdaq' }
  ]]])
  const found = suggestions({ transactions, events, dismissed: new Set(['1:7:2026-05-11']), today: '2026-12-08' })
  assert.deepEqual(found.map((entry) => [entry.exDate, entry.amount, entry.withheld]), [['2026-08-11', 2.5, 0.5]])
})

test('a dividend from the home listing is suggested as an estimate', () => {
  const transactions = [{ account_id: 1, asset_id: 7, type: 'buy', date: '2026-01-05', quantity: 60, amount: 0, fee: 0 }]
  const events = new Map([[7, [...quarterly(0.78, ['2026-07-31']), ...quarterly(0.23, ['2026-12-09'], 'home')]]])
  const found = suggestions({ transactions, events, today: '2026-12-14' })
  assert.deepEqual(found.map((entry) => [entry.exDate, entry.amount, entry.estimated]), [['2026-12-09', 13.8, true], ['2026-07-31', 46.8, false]])
})

test('source answers are read', () => {
  assert.deepEqual(eventSource({ provider: 'yahoo', kind: 'stock', provider_id: 'BBD-B.TO' }), { source: 'tmx', ticker: 'BBD.B' })
  assert.deepEqual(eventSource({ provider: 'yahoo', kind: 'stock', provider_id: 'AAPL' }), { source: 'nasdaq', ticker: 'AAPL' })
  assert.equal(eventSource({ provider: 'yahoo', kind: 'stock', provider_id: 'SAP.DE' }), null)
  assert.equal(eventSource({ provider: 'coingecko', kind: 'crypto', provider_id: 'bitcoin' }), null)
  assert.equal(usDate('2/9/2027'), '2027-02-09')
  const tmx = parseTmx({ data: {
    getDividendsForSymbol: { dividends: [{ exDate: '2026-11-20', amount: 0.485, currency: 'CAD', payableDate: '2026-12-21' }, { exDate: 'bad', amount: 1 }] },
    getUpComingEventsForSymbol: [{ date: null, type: 'earnings' }, { date: '2026-12-21', type: 'dividends' }]
  } })
  assert.deepEqual(tmx, { dividends: [{ exDate: '2026-11-20', payDate: '2026-12-21', amount: 0.485, currency: 'CAD' }], earnings: [] })
  const nasdaq = parseNasdaqDividends({ data: { dividends: { rows: [
    { exOrEffDate: '11/12/2026', type: 'Cash', amount: '$0.27', paymentDate: '11/16/2026', currency: 'USD' },
    { exOrEffDate: 'N/A', type: 'Cash', amount: '$0.27' }
  ] } } })
  assert.deepEqual(nasdaq, [{ exDate: '2026-11-12', payDate: '2026-11-16', amount: 0.27, currency: 'USD' }])
  assert.deepEqual(parseNasdaqDividends({ data: { dividends: null } }), [])
  assert.deepEqual(parseEarningsDay({ data: { rows: [{ symbol: 'pg' }, { symbol: 'GE' }] } }), ['PG', 'GE'])
  const chart = parseChart({ chart: { result: [{ meta: { currency: 'GBp' }, timestamp: [], indicators: { quote: [{ close: [] }] }, events: { dividends: { 1700577000: { amount: 12, date: 1700577000 } } } }] } })
  assert.deepEqual(chart.dividends, [{ exDate: '2023-11-21', amount: 0.12, currency: 'GBP' }])
})

const usProviders = (calls = []) => fakeProviders({
  calls,
  closes: { AAPL: [{ date: '2026-12-08', close: 210 }] },
  dividends: { AAPL: quarterly(0.26, ['2026-02-09', '2026-05-11', '2026-08-11']).concat(quarterly(0.27, ['2026-11-10'])).map(({ source, payDate, ...rest }) => rest) },
  events: { AAPL: { dividends: [{ exDate: '2026-11-10', payDate: '2026-11-13', amount: 0.27, currency: 'USD' }], earnings: [] } },
  earningsDays: { '2026-12-10': ['AAPL'], '2026-12-11': ['MSFT'] }
})

test('dividends are suggested, dismissed and accepted; the calendar and yield follow', () => {
  const calls = []
  return withApp({ providers: usProviders(calls) }, async ({ ok, api, server }) => {
    const account = (await ok('POST', '/api/accounts', { name: 'Broker', currency: 'USD' })).account
    const aapl = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'AAPL' })).asset
    await ok('POST', '/api/transactions', { accountId: account.id, assetId: aapl.id, type: 'buy', date: '2026-01-05', quantity: 10, price: 150 })
    await ok('POST', '/api/transactions', { accountId: account.id, assetId: aapl.id, type: 'dividend', date: '2026-02-12', amount: 2.6, fee: 0.4 })
    const status = await server.refreshMarketData()
    assert.deepEqual(status.errors, [])
    // Weekdays of the next four weeks, once a week.
    assert.equal(calls.filter((call) => call.source === 'earnings').length, 20)
    await server.refreshMarketData()
    assert.equal(calls.filter((call) => call.source === 'earnings').length, 20)

    let { suggestions } = await ok('GET', '/api/income/suggestions')
    assert.deepEqual(suggestions.map((entry) => [entry.exDate, entry.date, entry.amount, entry.symbol, entry.accountName]), [
      ['2026-11-10', '2026-11-13', 2.7, 'AAPL', 'Broker'],
      ['2026-08-11', '2026-08-11', 2.6, 'AAPL', 'Broker'],
      ['2026-05-11', '2026-05-11', 2.6, 'AAPL', 'Broker']
    ])
    assert.ok(Math.abs(suggestions[0].withheld - 0.42) < 0.011)
    assert.equal((await api('POST', '/api/income/suggestions/dismiss', { accountId: account.id, assetId: aapl.id, exDate: 'nope' })).status, 400)
    assert.equal((await api('POST', '/api/income/suggestions/dismiss', { accountId: account.id, assetId: aapl.id, exDate: '2026-05-11' })).status, 204)
    await ok('POST', '/api/transactions', { accountId: account.id, assetId: aapl.id, type: 'dividend', date: '2026-08-11', amount: 2.6 })
    suggestions = (await ok('GET', '/api/income/suggestions')).suggestions
    assert.deepEqual(suggestions.map((entry) => entry.exDate), ['2026-11-10'])

    assert.equal((await ok('GET', '/api/income/summary')).receivedBase, null)
    const summary = await ok('GET', `/api/income/summary?account=${account.id}`)
    const row = summary.holdings[0]
    assert.equal(row.perYear, 4)
    assert.ok(Math.abs(row.trailingPerUnit - 1.05) < 1e-9)
    assert.ok(Math.abs(row.yield - 1.05 / 210) < 1e-9)
    assert.ok(Math.abs(row.yieldOnCost - 1.05 / 150) < 1e-9)
    assert.ok(Math.abs(row.forward - 10.8) < 1e-9)
    assert.deepEqual([row.next.exDate, row.next.payDate, row.next.estimated], ['2027-02-09', '2027-02-12', true])
    assert.ok(Math.abs(summary.receivedBase - (2.2 + 2.6)) < 1e-9)

    const { entries } = await ok('GET', '/api/income/calendar?from=2026-11-01&to=2027-02-28')
    assert.deepEqual(entries.map((entry) => [entry.type, entry.date, entry.estimated ?? false]), [
      ['ex', '2026-11-10', false], ['pay', '2026-11-13', false], ['earnings', '2026-12-10', false],
      ['ex', '2027-02-09', true], ['pay', '2027-02-12', true]
    ])
    assert.equal((await api('GET', '/api/income/calendar?from=2027-01-01&to=2026-01-01')).status, 400)
  })
})

test('a TSX stock gets pay dates and earnings from TMX; a failing source is reported', () => {
  const fail = new Set(['events'])
  const providers = fakeProviders({
    fail,
    dividends: { 'MFC.TO': [{ exDate: '2026-11-20', amount: 0.485, currency: 'CAD' }] },
    events: { 'MFC.TO': { dividends: [{ exDate: '2026-11-20', payDate: '2026-12-21', amount: 0.485, currency: 'CAD' }], earnings: ['2027-02-11'] } }
  })
  return withApp({ providers }, async ({ ok, server }) => {
    const account = (await ok('POST', '/api/accounts', { name: 'TFSA', currency: 'CAD' })).account
    const mfc = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'MFC.TO' })).asset
    await ok('POST', '/api/transactions', { accountId: account.id, assetId: mfc.id, type: 'buy', date: '2026-11-01', quantity: 100, price: 45 })
    const failed = await server.refreshMarketData()
    assert.ok(failed.errors.some((error) => error.symbol === 'MFC.TO' && /TMX/.test(error.message)))
    fail.delete('events')
    await server.refreshMarketData()
    const { entries } = await ok('GET', '/api/income/calendar?from=2026-11-01&to=2027-02-28')
    assert.deepEqual(entries.filter((entry) => !entry.estimated).map((entry) => [entry.type, entry.date]), [['ex', '2026-11-20'], ['pay', '2026-12-21'], ['earnings', '2027-02-11']])
    assert.equal(entries.find((entry) => entry.type === 'pay').amount, 48.5)
    // Not paid yet: no suggestion.
    assert.deepEqual((await ok('GET', '/api/income/suggestions')).suggestions, [])
  })
})

test('prices stored before dividends were kept are fetched in full once more', () => {
  const calls = []
  return withApp({ providers: usProviders(calls) }, async ({ ok, db, server }) => {
    const aapl = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'AAPL' })).asset
    await server.refreshMarketData()
    const yahooFrom = () => calls.filter((call) => call.source === 'yahoo').map((call) => call.from)
    calls.length = 0
    await server.refreshMarketData()
    assert.deepEqual(yahooFrom(), ['2026-12-08'])
    // As an upgraded database: prices asked from five years back, dividends never.
    db.prepare('DELETE FROM dividend_history_starts').run()
    calls.length = 0
    await server.refreshMarketData()
    assert.deepEqual(yahooFrom(), ['2021-12-08'])
    calls.length = 0
    await server.refreshMarketData()
    assert.deepEqual(yahooFrom(), ['2026-12-08'])
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM dividend_events WHERE asset_id = ?').get(aapl.id).n, 4)
  })
})

test('Nasdaq\'s next earnings date: set by the company or estimated by its vendor', () => {
  assert.deepEqual(parseEarningsDate({ data: { reportText: 'Micron Technology, Inc. Common Stock is expected* to report earnings on  12/17/2026 after market close.' } }), { date: '2026-12-17', estimated: false })
  assert.deepEqual(parseEarningsDate({ data: { reportText: 'Amazon.com, Inc. Common Stock is estimated to report earnings on  02/04/2027. The upcoming earnings date is derived from an algorithm.' } }), { date: '2027-02-04', estimated: true })
  assert.equal(parseEarningsDate({ data: { reportText: 'Our vendor, Zacks Investment Research, hasn\'t provided us with the upcoming earnings report date.' } }), null)
  assert.equal(parseEarningsDate({ data: null, status: { rCode: 400 } }), null)
  assert.deepEqual(parseEarningsDate({ data: null, status: { rCode: 400, bCodeMessage: [{ code: 1001, errorMessage: 'Symbol not exists.' }] } }), { unlisted: true })
})
