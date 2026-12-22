import assert from 'node:assert/strict'
import test from 'node:test'

import { yearRecord } from '../src/server/portfolio/year-record.js'

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} is not ${expected}`)
const fx = { convert: (amount, from, to) => (from === to ? amount : from === 'EUR' ? amount * 2 : null) }
const asset = (id, symbol, extra = {}) => [id, { id, symbol, currency: 'USD', provider: 'yahoo', ...extra }]
const accounts = new Map([[1, { cost_method: 'average' }], [2, { cost_method: 'average' }]])
const t = (assetId, type, date, fields = {}, account = 1) => ({ account_id: account, asset_id: assetId, type, date, currency: 'USD', fee: 0, ...fields })
const year = (options) => yearRecord({ accounts, fx, currency: 'USD', from: '2026-01-01', to: '2026-12-31', ...options })

test('weights, price change and gain of what was held, bought and sold', () => {
  const record = year({
    assets: new Map([asset(1, 'OLD'), asset(2, 'NEW'), asset(3, 'GONE'), asset(4, 'BEFORE')]),
    closes: new Map([[1, [['2025-12-31', 10], ['2026-12-31', 12]]], [2, [['2026-07-01', 20], ['2026-12-31', 15]]], [3, [['2025-12-30', 5], ['2026-03-01', 8]]], [4, [['2025-01-01', 1]]]]),
    transactions: [
      t(4, 'buy', '2025-01-01', { quantity: 5, price: 1 }), t(4, 'sell', '2025-02-01', { quantity: 5, price: 1 }),
      t(1, 'buy', '2025-06-01', { quantity: 30, price: 9 }), t(3, 'buy', '2025-06-01', { quantity: 20, price: 5 }),
      t(3, 'sell', '2026-03-01', { quantity: 20, price: 8, fee: 1 }), t(1, 'dividend', '2026-05-01', { amount: 6 }), t(2, 'buy', '2026-07-01', { quantity: 10, price: 20, fee: 2 })
    ],
    points: [{ date: '2025-12-31', value: 400 }, { date: '2026-12-31', value: 600 }]
  })
  const [old, bought, gone] = record.holdings
  assert.deepEqual(record.holdings.map((row) => row.asset.symbol), ['OLD', 'NEW', 'GONE'])
  near(old.startWeight, 0.75)
  near(old.endWeight, 0.6)
  near(old.priceChange, 0.2)
  near(old.gainOfPortfolio, 66 / 600)
  assert.deepEqual([bought.heldAtStart, bought.heldAtEnd, bought.startWeight, bought.priceFrom], [false, true, 0, '2026-07-01'])
  near(bought.priceChange, -0.25)
  near(bought.gainOfPortfolio, -52 / 600)
  assert.deepEqual([gone.heldAtStart, gone.heldAtEnd, gone.endWeight], [true, false, 0])
  near(gone.gainOfPortfolio, 59 / 600)
  near(record.cashShare, 90 / 600)
})

test('a split, before or after the year ends, changes no value', () => {
  // Yahoo closes are already divided by the split.
  const closes = new Map([[1, [['2025-12-31', 10], ['2026-12-31', 11]]]])
  const points = [{ date: '2025-12-31', value: 200 }, { date: '2026-12-31', value: 220 }]
  for (const date of ['2026-06-01', '2027-02-01']) {
    const [row] = year({ assets: new Map([asset(1, 'ONE')]), closes, points, transactions: [t(1, 'buy', '2025-06-01', { quantity: 10, price: 20 }), t(1, 'split', date, { quantity: 2 })] }).holdings
    near(row.startWeight, 1)
    near(row.endWeight, 1)
    near(row.gainOfPortfolio, 20 / 220)
  }
})

test('moving units between accounts makes nothing; a missing price or rate is unknown', () => {
  const closes = new Map([[1, [['2025-12-31', 10], ['2026-06-01', 11], ['2026-12-31', 12]]]])
  const points = [{ date: '2025-12-31', value: 100 }, { date: '2026-12-31', value: 120 }]
  const [moved] = year({ assets: new Map([asset(1, 'ONE')]), closes, points, transactions: [t(1, 'buy', '2025-06-01', { quantity: 10, price: 9 }), t(1, 'transfer_out', '2026-06-01', { quantity: 10, price: 0 }), t(1, 'transfer_in', '2026-06-01', { quantity: 10, price: 9 }, 2)] }).holdings
  near(moved.gainOfPortfolio, 20 / 120)
  assert.equal(moved.heldAtStart, true)
  const [unpriced] = year({ assets: new Map([asset(1, 'ONE')]), closes: new Map(), points, transactions: [t(1, 'buy', '2026-06-01', { quantity: 10, price: 9 })] }).holdings
  assert.deepEqual([unpriced.endWeight, unpriced.priceChange, unpriced.gainOfPortfolio, unpriced.heldAtEnd], [null, null, null, true])
  const [foreign] = year({ assets: new Map([asset(1, 'ONE', { currency: 'JPY' })]), closes, points, transactions: [t(1, 'buy', '2026-06-01', { quantity: 10, price: 9, currency: 'JPY' })] }).holdings
  assert.equal(foreign.endWeight, null)
  assert.deepEqual(year({ assets: new Map(), closes, points: [], transactions: [] }), { from: '2026-01-01', to: '2026-12-31', holdings: [], cashShare: null })
})
