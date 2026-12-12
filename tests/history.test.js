import assert from 'node:assert/strict'
import test from 'node:test'

import { createFxTable } from '../src/server/market-data/fx.js'
import { rangeStart, valueHistory } from '../src/server/portfolio/history.js'
import { fakeProviders, withApp } from './helpers/app.js'

const close = (actual, expected, digits = 6) => assert.ok(Math.abs(actual - expected) < 10 ** -digits, `${actual} is not ${expected}`)

const accounts = new Map([[1, { cost_method: 'average' }]])
const assets = new Map([[7, { id: 7, symbol: 'ABC', currency: 'USD', provider: 'yahoo' }], [8, { id: 8, symbol: 'OWN', currency: 'EUR', provider: 'manual' }]])
const fx = createFxTable([{ currency: 'USD', date: '2026-01-01', per_eur: 2 }, { currency: 'USD', date: '2026-01-04', per_eur: 1 }])
let id = 0
const tx = (fields) => ({ id: ++id, account_id: 1, asset_id: 7, fee: 0, currency: 'USD', amount: null, quantity: null, price: null, ...fields })
const run = (transactions, closes, options = {}) => valueHistory({ transactions, accounts, assets, closes: new Map(Object.entries(closes).map(([key, rows]) => [Number(key), rows])), fx, currency: 'EUR', from: '0000-01-01', to: '2026-01-06', ...options })

test('ranges start a month, a year, five years, the first of January or the first trade back', () => {
  assert.equal(rangeStart('1m', '2026-03-31'), '2026-02-28')
  assert.equal(rangeStart('1y', '2024-02-29'), '2023-02-28')
  assert.equal(rangeStart('ytd', '2026-12-08'), '2026-01-01')
  assert.equal(rangeStart('5y', '2026-02-28'), '2021-02-28')
  assert.equal(rangeStart('max', '2026-12-08'), '0000-01-01')
})

test('every calendar day is valued at the last earlier close and rate', () => {
  const result = run([tx({ type: 'buy', date: '2026-01-02', quantity: 10, price: 10, fee: 2 })], { 7: [['2026-01-02', 10], ['2026-01-05', 14]] })
  assert.deepEqual(result.points.map((point) => point.date), ['2026-01-02', '2026-01-03', '2026-01-04', '2026-01-05', '2026-01-06'])
  // 2 dollars a euro until the 4th, then 1.
  assert.deepEqual(result.points.map((point) => point.value), [50, 50, 100, 140, 140])
  assert.deepEqual(result.points.map((point) => point.cost), [51, 51, 51, 51, 51])
  assert.equal(result.points[0].inflow, 51)
  assert.deepEqual(result.points.map((point) => point.netDeposits), [51, 51, 51, 51, 51])
  assert.deepEqual(result.warnings, [])
})

test('a held asset without a close counts at cost with a warning, never zero', () => {
  const result = run([tx({ type: 'buy', date: '2026-01-02', quantity: 1, price: 30 })], { 7: [['2026-01-05', 40]] })
  assert.deepEqual(result.points.map((point) => point.value), [15, 15, 15, 40, 40])
  assert.match(result.warnings[0], /No price yet for ABC/)
})

test('splits apply from their day; Yahoo closes before them are scaled', () => {
  const rows = [tx({ type: 'buy', date: '2026-01-04', quantity: 2, price: 50 }), tx({ type: 'split', date: '2026-01-05', quantity: 2 })]
  // Yahoo already halved the closes before the split.
  const result = run(rows, { 7: [['2026-01-04', 25], ['2026-01-05', 26]] })
  assert.deepEqual(result.points.map((point) => point.value), [100, 104, 104])
  const manual = run(rows.map((row) => ({ ...row, asset_id: 8, currency: 'EUR' })), { 8: [['2026-01-04', 50], ['2026-01-05', 26]] })
  assert.deepEqual(manual.points.map((point) => point.value), [100, 104, 104])
})

test('sales, dividends and fees move money out of and into positions', () => {
  const result = run([
    tx({ type: 'buy', date: '2026-01-04', quantity: 2, price: 50 }),
    tx({ type: 'dividend', date: '2026-01-05', amount: 3, fee: 1 }),
    tx({ type: 'sell', date: '2026-01-06', quantity: 1, price: 60, fee: 1 }),
    tx({ asset_id: null, type: 'fee', date: '2026-01-06', amount: 4, currency: 'EUR' }),
    tx({ asset_id: null, type: 'deposit', date: '2026-01-04', amount: 500, currency: 'EUR' })
  ], { 7: [['2026-01-04', 50], ['2026-01-06', 60]] })
  const last = result.points.at(-1)
  assert.equal(last.outflow, 59)
  assert.equal(last.inflow, 4)
  assert.equal(last.netDeposits, 100 - 2 - 59 + 4)
  assert.equal(last.value, 60)
  assert.equal(last.cost, 50)
})

test('a later range keeps the replay from the first trade and the day before as opening', () => {
  const result = run([tx({ type: 'buy', date: '2026-01-02', quantity: 1, price: 30 })], { 7: [['2026-01-02', 30], ['2026-01-05', 40]] }, { from: '2026-01-05' })
  assert.equal(result.from, '2026-01-05')
  assert.deepEqual(result.opening, { value: 30, cost: 15, netDeposits: 15 })
  assert.deepEqual(result.points.map((point) => point.value), [40, 40])
})

const providers = () => fakeProviders({
  closes: {
    'VWCE.DE': [{ date: '2026-11-02', close: 150 }, { date: '2026-12-07', close: 160 }, { date: '2026-12-08', close: 166 }],
    AAPL: [{ date: '2026-11-03', close: 210 }, { date: '2026-12-08', close: 220 }]
  },
  rates: [{ currency: 'USD', date: '2026-01-02', perEur: 1.25 }, { currency: 'USD', date: '2026-12-08', perEur: 1.1 }, { currency: 'CAD', date: '2026-01-02', perEur: 1.5 }]
})

test('the history ends on the summary total, for the whole and for one account', () => withApp({ providers: providers() }, async ({ ok, api }) => {
  const broker = (await ok('POST', '/api/accounts', { name: 'Broker', currency: 'USD' })).account
  const other = (await ok('POST', '/api/accounts', { name: 'Other', currency: 'EUR', costMethod: 'fifo' })).account
  const vwce = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'VWCE.DE' })).asset
  const aapl = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'AAPL' })).asset
  await ok('POST', '/api/transactions', { accountId: broker.id, assetId: aapl.id, type: 'buy', date: '2026-11-03', quantity: 3, price: 205, fee: 1 })
  await ok('POST', '/api/transactions', { accountId: other.id, assetId: vwce.id, type: 'buy', date: '2026-11-02', quantity: 7, price: 149 })
  await ok('POST', '/api/transactions', { accountId: other.id, assetId: vwce.id, type: 'sell', date: '2026-12-01', quantity: 2, price: 155, fee: 1 })
  await ok('PATCH', '/api/profile', { baseCurrency: 'CAD' })
  await ok('POST', '/api/market-data/refresh')

  for (const account of [null, broker.id, other.id]) {
    const suffix = account ? `&account=${account}` : ''
    const [summary, history] = await Promise.all([ok('GET', `/api/portfolio/summary?${suffix}`), ok('GET', `/api/portfolio/history?range=max${suffix}`)])
    assert.equal(history.currency, summary.currency)
    assert.equal(history.points.at(-1).value.toFixed(2), summary.summary.valueBase.toFixed(2))
    close(history.points.at(-1).cost, summary.summary.costBase)
  }
  const month = await ok('GET', '/api/portfolio/history?range=1m')
  assert.equal(month.points[0].date, '2026-11-08')
  assert.equal(month.points.length, 31)
  assert.deepEqual(Object.keys(month.points[0]).sort(), ['cost', 'date', 'growth', 'netDeposits', 'value'])
  assert.equal((await api('GET', '/api/portfolio/history?range=2w')).status, 400)
}))

test('five years of thirty assets answers quickly', () => {
  const many = new Map()
  const closes = new Map()
  const rows = []
  for (let asset = 1; asset <= 30; asset += 1) {
    many.set(asset, { id: asset, symbol: `A${asset}`, currency: asset % 2 ? 'USD' : 'EUR', provider: 'yahoo' })
    const series = []
    for (let day = 0; day < 1826; day += 1) {
      const date = new Date(Date.UTC(2021, 11, 9) + day * 86_400_000).toISOString().slice(0, 10)
      if (day % 7 < 5) series.push([date, 100 + Math.sin(day / 30 + asset) * 10])
      if (day % 40 === asset) rows.push(tx({ asset_id: asset, type: 'buy', date, quantity: 1, price: 100 }))
    }
    closes.set(asset, series)
  }
  rows.sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id)
  const started = performance.now()
  const result = valueHistory({ transactions: rows, accounts, assets: many, closes, fx, currency: 'EUR', from: '0000-01-01', to: '2026-12-08' })
  const took = performance.now() - started
  assert.ok(result.points.length > 1700)
  assert.ok(took < 500, `took ${took} ms`)
})
