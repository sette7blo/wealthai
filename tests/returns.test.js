import assert from 'node:assert/strict'
import test from 'node:test'

import { createFxTable } from '../src/server/market-data/fx.js'
import { valueHistory } from '../src/server/portfolio/history.js'
import { growthIndex, irr, rangeReturns, rebase } from '../src/server/portfolio/returns.js'
import { fakeProviders, withApp } from './helpers/app.js'

const close = (actual, expected, digits = 6) => assert.ok(Math.abs(actual - expected) < 10 ** -digits, `${actual} is not ${expected}`)

const accounts = new Map([[1, { cost_method: 'average' }]])
const assets = new Map([[8, { id: 8, symbol: 'OWN', currency: 'EUR', provider: 'manual' }]])
let id = 0
const tx = (fields) => ({ id: ++id, account_id: 1, asset_id: 8, fee: 0, currency: 'EUR', amount: null, quantity: null, price: null, ...fields })
function returns(transactions, closes, from = '0000-01-01', to = '2026-01-05') {
  const history = valueHistory({ transactions, accounts, assets, closes: new Map([[8, closes]]), fx: createFxTable([]), currency: 'EUR', from, to })
  return rangeReturns(history.from, history.opening, history.points)
}

test('a single buy held: both returns are the price change', () => {
  const result = returns([tx({ type: 'buy', date: '2026-01-01', quantity: 10, price: 10 })], [['2026-01-01', 10], ['2026-01-04', 12]])
  close(result.timeWeighted, 0.2)
  close(result.moneyWeighted, 0.2)
  assert.equal(result.annualised, false)
})

test('a second buy at a higher price leaves the time-weighted return alone', () => {
  const result = returns([
    tx({ type: 'buy', date: '2026-01-01', quantity: 10, price: 10 }),
    tx({ type: 'buy', date: '2026-01-03', quantity: 10, price: 12 })
  ], [['2026-01-01', 10], ['2026-01-03', 12], ['2026-01-05', 15]])
  close(result.timeWeighted, 0.5)
  // The money-weighted rate weighs the later, larger sum: it differs.
  assert.ok(Math.abs(result.moneyWeighted - 0.5) > 0.01, String(result.moneyWeighted))
  // -100 on day 0, -120 on day 2, +300 on day 4 at the period rate.
  const daily = (1 + result.moneyWeighted) ** (1 / 4)
  close(-100 - 120 / daily ** 2 + 300 / daily ** 4, 0, 6)
})

test('a full sale mid-range ends both returns at the sale', () => {
  const result = returns([
    tx({ type: 'buy', date: '2026-01-01', quantity: 10, price: 10 }),
    tx({ type: 'sell', date: '2026-01-03', quantity: 10, price: 11 })
  ], [['2026-01-01', 10], ['2026-01-03', 11], ['2026-01-05', 50]])
  close(result.timeWeighted, 0.1)
  close(result.moneyWeighted, 0.1)
})

test('a dividend counts as return', () => {
  const result = returns([
    tx({ type: 'buy', date: '2026-01-01', quantity: 10, price: 10 }),
    tx({ type: 'dividend', date: '2026-01-03', amount: 5 })
  ], [['2026-01-01', 10]])
  close(result.timeWeighted, 0.05)
  // Paid early, so the money-weighted rate is a little higher.
  assert.ok(result.moneyWeighted > 0.05 && result.moneyWeighted < 0.052, String(result.moneyWeighted))
})

test('a range that starts later measures from the value the day before', () => {
  const result = returns([tx({ type: 'buy', date: '2025-01-01', quantity: 10, price: 10 })], [['2025-01-01', 10], ['2025-12-31', 20], ['2026-01-04', 25]], '2026-01-01')
  close(result.timeWeighted, 0.25)
  close(result.moneyWeighted, 0.25)
})

test('a year or more is annualised', () => {
  const result = returns([tx({ type: 'buy', date: '2024-01-05', quantity: 1, price: 100 })], [['2024-01-05', 100], ['2026-01-04', 121]])
  close(result.timeWeighted, 0.21)
  assert.equal(result.annualised, true)
  close(result.moneyWeighted, 0.1, 3)
})

test('irr needs money both ways and falls back to bisection', () => {
  assert.equal(irr([{ years: 0, amount: -100 }]), null)
  close(irr([{ years: 0, amount: -100 }, { years: 1, amount: 0.5 }]), -0.995, 6)
})

test('the history answers the returns per account', () => withApp({ providers: fakeProviders({ closes: { 'VWCE.DE': [{ date: '2026-11-02', close: 100 }, { date: '2026-12-08', close: 110 }] } }) }, async ({ ok }) => {
  const account = (await ok('POST', '/api/accounts', { name: 'Broker', currency: 'EUR' })).account
  const vwce = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'VWCE.DE' })).asset
  await ok('POST', '/api/transactions', { accountId: account.id, assetId: vwce.id, type: 'buy', date: '2026-11-02', quantity: 5, price: 100 })
  await ok('POST', '/api/market-data/refresh')
  const history = await ok('GET', `/api/portfolio/history?range=ytd&account=${account.id}`)
  close(history.returns.timeWeighted, 0.1)
  close(history.returns.moneyWeighted, 0.1)
  assert.equal(history.returns.annualised, false)
  close(history.gain, 50)
}))

test('the growth of 100 follows the price, not the money put in', () => {
  const transactions = [
    tx({ type: 'buy', date: '2026-01-01', quantity: 10, price: 10 }),
    tx({ type: 'buy', date: '2026-01-03', quantity: 90, price: 12 })
  ]
  const history = valueHistory({ transactions, accounts, assets, closes: new Map([[8, [['2026-01-01', 10], ['2026-01-02', 11], ['2026-01-03', 12], ['2026-01-04', 6]]]]), fx: createFxTable([]), currency: 'EUR', from: '0000-01-01', to: '2026-01-04' })
  const growth = growthIndex(history.opening, history.points)
  close(growth[0], 100)
  close(growth.at(-1), 60)
  close(growth.at(-1) / 100 - 1, rangeReturns(history.from, history.opening, history.points).timeWeighted)
})

test('nothing in yet is null; a later index is put on the same scale', () => {
  const growth = growthIndex({ value: 0 }, [{ value: 0, inflow: 0, outflow: 0 }, { value: 110, inflow: 100, outflow: 0 }, { value: 121, inflow: 0, outflow: 0 }])
  assert.equal(growth[0], null)
  close(growth[1], 110)
  assert.deepEqual(rebase([50, null, 60], growth).map((v) => v && Math.round(v)), [null, null, 121])
  assert.deepEqual(rebase([50, 50, 55], growth).map((v) => v && Math.round(v * 10) / 10), [null, 110, 121])
})
