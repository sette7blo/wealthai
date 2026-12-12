import assert from 'node:assert/strict'
import test from 'node:test'

import { mirror, totalReturnIndex, yearly } from '../src/server/portfolio/benchmark.js'
import { fakeProviders, withApp } from './helpers/app.js'

const close = (a, b) => Math.abs(a - b) < 1e-9

test('the index reinvests dividends at the ex-date close and converts each day', () => {
  const days = ['2026-01-01', '2026-01-02', '2026-01-03', '2026-01-04']
  const closes = [['2026-01-02', 100], ['2026-01-04', 110]]
  const index = totalReturnIndex({ days, closes, dividends: [{ exDate: '2026-01-03', amount: 2 }], rate: (day) => (day === '2026-01-04' ? 2 : 1) })
  assert.equal(index[0], null)
  assert.equal(index[1], 100)
  assert.ok(close(index[2], 102))
  assert.ok(close(index[3], 110 * 1.02 * 2))
})

test('the mirror starts at the portfolio value and follows its flows', () => {
  const points = [
    { value: 1000, inflow: 1000, outflow: 0 },
    { value: 1100, inflow: 0, outflow: 0 },
    { value: 1700, inflow: 500, outflow: 0 },
    { value: 0, inflow: 0, outflow: 5000 }
  ]
  const values = mirror(points, [100, 110, 120, 100])
  assert.deepEqual(values.slice(0, 2), [1000, 1100])
  assert.ok(close(values[2], 1700))
  assert.equal(values[3], 0)
  assert.deepEqual(mirror(points.slice(0, 2), [null, 100]), [null, 1100])
})

test('years compare from the same day; since the start is annualised past a year', () => {
  const points = [
    { date: '2025-06-02', value: 1000, inflow: 1000, outflow: 0 },
    { date: '2025-12-31', value: 1100, inflow: 0, outflow: 0 },
    { date: '2026-06-01', value: 1800, inflow: 600, outflow: 0 },
    { date: '2026-12-08', value: 1980, inflow: 0, outflow: 0 }
  ]
  const { years, since } = yearly({ opening: { value: 0 }, points, index: [100, 110, 120, 132], today: '2026-12-08' })
  assert.deepEqual(years.map((row) => [row.year, row.toDate, row.partial]), [[2025, false, true], [2026, true, false]])
  assert.ok(close(years[0].portfolio, 0.1) && close(years[0].benchmark, 0.1) && close(years[0].difference, 0))
  assert.ok(close(years[1].portfolio, (1200 / 1100) * (1980 / 1800) - 1))
  assert.ok(close(years[1].benchmark, 0.2))
  assert.equal(since.annualised, true)
  assert.ok(close(since.portfolio, since.benchmark))
  assert.equal(yearly({ opening: { value: 0 }, points, index: [null, 110, 120, 132], today: '2026-12-08' }).years[0].benchmark, null)
})

test('a portfolio that only holds its benchmark matches it, a mid-year buy included', () => {
  const providers = fakeProviders({ closes: { 'VWCE.DE': [{ date: '2025-06-02', close: 100 }, { date: '2025-12-31', close: 110 }, { date: '2026-06-01', close: 115 }, { date: '2026-12-08', close: 121 }] } })
  return withApp({ providers }, async ({ ok, api, server }) => {
    const account = (await ok('POST', '/api/accounts', { name: 'Broker', currency: 'EUR' })).account
    const vwce = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'VWCE.DE' })).asset
    await ok('POST', '/api/transactions', { accountId: account.id, assetId: vwce.id, type: 'buy', date: '2025-06-02', quantity: 10, price: 100 })
    await ok('POST', '/api/transactions', { accountId: account.id, assetId: vwce.id, type: 'buy', date: '2026-06-01', quantity: 5, price: 115 })
    await server.refreshMarketData()
    assert.equal((await ok('GET', '/api/portfolio/years')).benchmark, null)
    assert.equal((await api('PATCH', '/api/profile', { benchmarkAssetId: 999 })).status, 400)
    // The long view is the default; choosing the chart first is kept.
    assert.equal((await ok('GET', '/api/profile')).profile.longView, true)
    assert.equal((await ok('PATCH', '/api/profile', { longView: false })).profile.longView, false)
    assert.equal((await ok('GET', '/api/profile')).profile.longView, false)
    const { profile } = await ok('PATCH', '/api/profile', { benchmarkAssetId: vwce.id, longView: true })
    assert.deepEqual([profile.benchmarkAssetId, profile.longView], [vwce.id, true])

    const { years, since, benchmark } = await ok('GET', '/api/portfolio/years')
    assert.equal(benchmark.symbol, 'VWCE.DE')
    assert.deepEqual(years.map((row) => row.year), [2025, 2026])
    for (const row of years) assert.ok(Math.abs(row.difference) < 1e-9, `${row.year}: ${row.difference}`)
    assert.ok(Math.abs(years[1].portfolio - 0.1) < 1e-9)
    assert.ok(Math.abs(since.portfolio - since.benchmark) < 1e-9)

    const history = await ok('GET', '/api/portfolio/history?range=max')
    assert.equal(history.benchmark.asset.id, vwce.id)
    history.points.forEach((point, i) => assert.ok(Math.abs(point.value - history.benchmark.values[i]) < 1e-6, point.date))
    assert.ok(Math.abs(history.benchmark.timeWeighted - 0.21) < 1e-9)
    // Growth of 100: the same line for both, deposits left out.
    assert.equal(history.points[0].growth, 100)
    history.points.forEach((point, i) => assert.ok(Math.abs(point.growth - history.benchmark.growth[i]) < 1e-6, point.date))
    assert.ok(Math.abs(history.points.at(-1).growth - 121) < 1e-6)
    assert.equal((await ok('PATCH', '/api/profile', { benchmarkAssetId: null })).profile.benchmarkAssetId, null)
    assert.equal((await ok('GET', '/api/portfolio/history?range=max')).benchmark, null)
  })
})

test('a benchmark not held is priced from the first trade', () => {
  const calls = []
  return withApp({ providers: fakeProviders({ calls }) }, async ({ ok, server }) => {
    const account = (await ok('POST', '/api/accounts', { name: 'Broker', currency: 'EUR' })).account
    const vwce = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'VWCE.DE' })).asset
    await ok('POST', '/api/transactions', { accountId: account.id, assetId: vwce.id, type: 'buy', date: '2019-03-01', quantity: 1, price: 70 })
    const aapl = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'AAPL' })).asset
    await ok('PATCH', '/api/profile', { benchmarkAssetId: aapl.id })
    calls.length = 0
    await server.refreshMarketData()
    assert.ok(calls.some((call) => call.source === 'yahoo' && call.id === 'AAPL' && call.from === '2019-03-01'), JSON.stringify(calls))
  })
})
