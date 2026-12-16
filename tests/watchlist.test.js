import assert from 'node:assert/strict'
import test from 'node:test'

import { fakeProviders, withApp } from './helpers/app.js'

const close = (a, b) => Math.abs(a - b) < 1e-9
const DAY = 86_400_000
// The test app's day is 2026-12-08.
const isoDays = (days) => new Date(Date.parse('2026-12-08T00:00:00Z') + days * DAY).toISOString().slice(0, 10)

const providers = (calls) => fakeProviders({
  calls,
  closes: { AAPL: [{ date: isoDays(-2), close: 200 }, { date: isoDays(-1), close: 210 }], 'MFC.TO': [{ date: isoDays(-1), close: 70 }] },
  events: { AAPL: { dividends: [{ exDate: isoDays(-60), payDate: isoDays(-57), amount: 0.25, currency: 'USD' }, { exDate: isoDays(-150), payDate: isoDays(-147), amount: 0.25, currency: 'USD' }, { exDate: isoDays(-240), payDate: isoDays(-237), amount: 0.25, currency: 'USD' }, { exDate: isoDays(-330), payDate: isoDays(-327), amount: 0.25, currency: 'USD' }], earnings: [] } },
  earningsDays: { [isoDays(3)]: ['AAPL'] },
  financials: {
    AAPL: { source: 'nasdaq', currency: 'USD', years: [{ periodEnd: '2025-09-30', figures: { revenue: 1000, netIncome: 250, equity: 500 } }], current: { marketValue: 2100 } },
    'MFC.TO': { source: 'tmx', currency: 'CAD', years: [{ periodEnd: '2025-12-31', figures: { revenue: 1000, netIncome: -50, equity: 500 } }], current: { marketValue: 700 } }
  }
})

test('watching an asset fetches its dates and figures and lists it against your value', () => {
  const calls = []
  return withApp({ providers: providers(calls) }, async ({ ok, api, server }) => {
    const aapl = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'AAPL' })).asset
    assert.equal(aapl.watched, false)
    assert.equal((await api('PATCH', `/api/assets/${aapl.id}`, { watched: 'yes' })).status, 400)
    // Not held and not watched: no events or figures asked for.
    await server.refreshMarketData()
    assert.equal(calls.filter((call) => call.source === 'events' || call.source === 'financials').length, 0)
    assert.deepEqual((await ok('GET', '/api/portfolio/watchlist')).rows, [])

    const watched = (await ok('PATCH', `/api/assets/${aapl.id}`, { watched: true, valueEstimate: 240 })).asset
    assert.equal(watched.watched, true)
    assert.match(watched.watchedSince, /^\d{4}-\d{2}-\d{2}$/)
    await server.refreshMarketData()
    assert.ok(calls.some((call) => call.source === 'events' && call.id === 'AAPL'))
    assert.ok(calls.some((call) => call.source === 'financials' && call.id === 'AAPL'))

    const [row] = (await ok('GET', '/api/portfolio/watchlist')).rows
    assert.equal(row.asset.symbol, 'AAPL')
    assert.equal(row.held, false)
    assert.equal(row.price, 210)
    assert.ok(close(row.dayChange, 0.05))
    assert.ok(close(row.marginOfSafety, 1 - 210 / 240))
    // 2100 of market value at 210: 10 shares, 25 a share of earnings.
    assert.ok(close(row.earningsYield, 25 / 210))
    assert.ok(close(row.returnOnEquity, 0.5))
    assert.ok(close(row.dividendYield, 1 / 210))
    assert.equal(row.nextEarnings, isoDays(3))

    // The calendar shows its coming dates, marked, without amounts.
    const calendar = await ok('GET', '/api/income/calendar')
    const mine = calendar.entries.filter((entry) => entry.symbol === 'AAPL')
    assert.ok(mine.some((entry) => entry.type === 'earnings' && entry.watched))
    assert.ok(mine.some((entry) => entry.type === 'ex' && entry.watched && entry.estimated && entry.amount === null))
    assert.ok(mine.every((entry) => entry.date >= isoDays(0)))

    // Watching again keeps the first day; unwatching takes it off.
    assert.equal((await ok('PATCH', `/api/assets/${aapl.id}`, { watched: true })).asset.watchedSince, watched.watchedSince)
    assert.equal((await ok('PATCH', `/api/assets/${aapl.id}`, { watched: false })).asset.watchedSince, null)
    assert.deepEqual((await ok('GET', '/api/portfolio/watchlist')).rows, [])
    assert.equal((await ok('GET', '/api/income/calendar')).entries.filter((entry) => entry.watched).length, 0)
  })
})

test('the watchlist puts what earns most for its price first, a loss after, no figures last, and marks what you hold', () => {
  return withApp({ providers: providers([]) }, async ({ ok, server }) => {
    const account = (await ok('POST', '/api/accounts', { name: 'Broker', currency: 'USD' })).account
    const aapl = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'AAPL' })).asset
    const ko = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'MFC.TO' })).asset
    const btc = (await ok('POST', '/api/assets', { provider: 'manual', symbol: 'GOLD', name: 'Gold', currency: 'USD' })).asset
    await ok('POST', '/api/transactions', { accountId: account.id, assetId: ko.id, type: 'buy', date: isoDays(-10), quantity: 5, price: 60 })
    await ok('PATCH', `/api/assets/${aapl.id}`, { watched: true, valueEstimate: 200 })
    await ok('PATCH', `/api/assets/${ko.id}`, { watched: true, valueEstimate: 100 })
    await ok('PATCH', `/api/assets/${btc.id}`, { watched: true })
    await server.refreshMarketData()
    const rows = (await ok('GET', '/api/portfolio/watchlist')).rows
    assert.deepEqual(rows.map((row) => row.asset.symbol), ['AAPL', 'MFC.TO', 'GOLD'])
    assert.deepEqual(rows.map((row) => row.held), [false, true, false])
    assert.ok(rows[0].earningsYield > 0)
    assert.ok(rows[1].earningsYield < 0)
    assert.equal(rows[2].earningsYield, null)
    assert.ok(rows[0].marginOfSafety < 0)
    assert.equal(rows[2].marginOfSafety, null)
  })
})

test('a US stock reporting beyond four weeks takes Nasdaq\'s next date, marked when estimated', () => {
  const calls = []
  const base = providers(calls)
  base.events.earningsDate = async (ticker) => {
    calls.push({ source: 'earningsDate', id: ticker })
    return ticker === 'TM' ? { date: isoDays(50), estimated: true } : null
  }
  return withApp({ providers: base }, async ({ ok, server }) => {
    for (const providerId of ['AAPL', 'TM']) {
      const asset = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId })).asset
      await ok('PATCH', `/api/assets/${asset.id}`, { watched: true })
    }
    await server.refreshMarketData()
    // AAPL is in the four-week calendar: no per-stock lookup.
    assert.deepEqual(calls.filter((call) => call.source === 'earningsDate').map((call) => call.id), ['TM'])
    const rows = (await ok('GET', '/api/portfolio/watchlist')).rows
    const bySymbol = Object.fromEntries(rows.map((row) => [row.asset.symbol, row]))
    assert.equal(bySymbol.AAPL.nextEarnings, isoDays(3))
    assert.equal(bySymbol.AAPL.nextEarningsEstimated, false)
    assert.equal(bySymbol.TM.nextEarnings, isoDays(50))
    assert.equal(bySymbol.TM.nextEarningsEstimated, true)
    const tm = bySymbol.TM.asset.id
    assert.equal((await ok('GET', `/api/income/assets/${tm}`)).nextEarningsEstimated, true)
    const calendar = await ok('GET', `/api/income/calendar?from=${isoDays(0)}&to=${isoDays(60)}`)
    assert.ok(calendar.entries.some((entry) => entry.symbol === 'TM' && entry.type === 'earnings' && entry.estimated))
  })
})

test('results list the coming dates of stocks held and watched, and why others have none', () => {
  const calls = []
  const base = providers(calls)
  base.events.earningsDate = async (ticker) => (ticker === 'TM' ? { unlisted: true } : null)
  return withApp({ providers: base }, async ({ ok, server }) => {
    for (const providerId of ['AAPL', 'TM', 'MFC.TO']) {
      const asset = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId })).asset
      await ok('PATCH', `/api/assets/${asset.id}`, { watched: true })
    }
    await server.refreshMarketData()
    const results = await ok('GET', '/api/income/results')
    assert.deepEqual(results.rows.map((row) => [row.symbol, row.date, row.held, row.estimated]), [['AAPL', isoDays(3), false, false]])
    assert.deepEqual(results.undated.map((row) => [row.symbol, row.reason]), [['MFC.TO', 'notAnnounced'], ['TM', 'noSource']])
  })
})
