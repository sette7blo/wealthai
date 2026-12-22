import assert from 'node:assert/strict'
import test from 'node:test'

import { cashGaps, entryWarnings, unusualTrades } from '../src/server/portfolio/entry-checks.js'
import { fakeProviders, withApp } from './helpers/app.js'

const assets = new Map([[1, { id: 1, symbol: 'ABC', provider: 'yahoo', currency: 'USD' }]])
const trade = (over = {}) => ({ id: 7, account_id: 1, asset_id: 1, type: 'buy', date: '2025-06-17', quantity: 20, price: 100, fee: 0, currency: 'USD', price_confirmed: 0, ...over })
const closes = new Map([[1, [['2025-06-02', 50], ['2025-06-12', 90], ['2025-06-17', 100], ['2025-06-20', 110]]]])
const flagged = (over, extra = []) => unusualTrades([trade(over), ...extra], assets, closes)

test('a trade is flagged only when far outside the closes around it', () => {
  assert.deepEqual(flagged({}), [])
  // Within the week's range and the room around it: 90 x 0.8 to 110 x 1.25.
  assert.deepEqual(flagged({ price: 72 }), [])
  assert.deepEqual(flagged({ price: 137.5 }), [])
  const [low] = flagged({ price: 43 })
  assert.deepEqual([low.transactionId, low.symbol, low.low, low.high], [7, 'ABC', 90, 110])
  assert.equal(flagged({ price: 140, type: 'sell' }).length, 1)
  // Confirmed, of another type, or on a day without closes around it.
  assert.deepEqual(flagged({ price: 43, price_confirmed: 1 }), [])
  assert.deepEqual(flagged({ price: 43, type: 'transfer_in' }), [])
  assert.deepEqual(flagged({ price: 43, date: '2024-01-05' }), [])
})

test('closes are scaled for a split recorded since, for that account only', () => {
  const split = (over = {}) => trade({ id: 8, type: 'split', date: '2025-09-01', quantity: 20, price: 0, ...over })
  assert.deepEqual(flagged({ quantity: 1, price: 2000 }, [split()]), [])
  assert.equal(flagged({ price: 100 }, [split()]).length, 1)
  assert.equal(flagged({ quantity: 1, price: 2000 }, [split({ account_id: 2 })]).length, 1)
  assert.deepEqual(flagged({ price: 100 }, [split({ date: '2025-01-01' })]), [])
})

test('cash below zero for a while in the past is a gap; settling, drift and today are not', () => {
  const accounts = new Map([[1, { id: 1, name: 'Broker', currency: 'USD', track_cash: 1 }], [2, { id: 2, name: 'Plain', currency: 'USD', track_cash: 0 }]])
  const fx = { rate: () => 1 }
  const deposit = (date, amount, account_id = 1) => ({ account_id, asset_id: null, type: 'deposit', date, amount, fee: 0, quantity: 0, price: 0, currency: 'USD' })
  const gaps = (...rows) => cashGaps(rows, accounts, fx)
  assert.deepEqual(gaps(trade({ date: '2019-06-17' }), deposit('2025-05-09', 2000)), [{ accountId: 1, account: 'Broker', currency: 'USD', from: '2019-06-17', to: '2025-05-09' }])
  assert.deepEqual(gaps(trade({ date: '2025-06-17' }), deposit('2025-06-20', 2000)), [])
  // The same day counts whole, whatever the order.
  assert.deepEqual(gaps(trade(), deposit('2025-06-17', 2000), deposit('2026-01-01', 5)), [])
  assert.deepEqual(gaps(deposit('2025-01-01', 1990), trade(), deposit('2026-01-01', 100)), [])
  assert.deepEqual(gaps(deposit('2025-01-01', 100), trade()), [])
  assert.deepEqual(gaps(trade({ account_id: 2 }), deposit('2026-01-01', 2000, 2)), [])
})

test('the words for Omaha keep to the range and hold no units or cash amounts', () => {
  const checks = { trades: [{ ...trade({ price: 43 }), symbol: 'ABC', low: 90, high: 110.123 }], cash: [{ account: 'Broker', currency: 'USD', from: '2019-01-01', to: '2025-01-01' }] }
  assert.deepEqual(entryWarnings(checks, '2026-01-01'), [])
  const [first, second] = entryWarnings(checks, '2024-01-01')
  assert.match(first, /buy of ABC on 2025-06-17 is recorded at 43 USD, but it closed between 90 and 110.12/)
  assert.doesNotMatch(first, /\b20\b/)
  assert.match(second, /Broker \(USD\) was below zero from 2019-01-01 to 2025-01-01/)
})

test('the API names an unusual trade until it is confirmed, and again once it changes', () => {
  const providers = fakeProviders({ closes: { 'VWCE.DE': [{ date: '2026-11-02', close: 130 }, { date: '2026-12-08', close: 166 }] } })
  return withApp({ providers }, async ({ ok, base }) => {
    const { account } = await ok('POST', '/api/accounts', { name: 'Broker', currency: 'EUR' })
    const { asset } = await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'VWCE.DE' })
    const { transaction } = await ok('POST', '/api/transactions', { accountId: account.id, assetId: asset.id, type: 'buy', date: '2026-11-02', quantity: 2, price: 50 })
    await ok('POST', '/api/market-data/refresh', {})
    const checks = async () => (await ok('GET', '/api/portfolio/entry-checks')).trades.map((entry) => entry.transactionId)
    assert.deepEqual(await checks(), [transaction.id])
    assert.match((await ok('GET', '/api/portfolio/history?range=max')).warnings.join(), /recorded at 50 EUR/)
    assert.equal((await fetch(`${base}/api/transactions/${transaction.id}/confirm-price`, { method: 'POST' })).status, 204)
    assert.deepEqual(await checks(), [])
    // Its note may change; its price may not.
    await ok('PATCH', `/api/transactions/${transaction.id}`, { note: 'staff plan' })
    assert.deepEqual(await checks(), [])
    await ok('PATCH', `/api/transactions/${transaction.id}`, { price: 60 })
    assert.deepEqual(await checks(), [transaction.id])
    assert.equal((await fetch(`${base}/api/transactions/999/confirm-price`, { method: 'POST' })).status, 404)
  })
})
