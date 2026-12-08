import assert from 'node:assert/strict'
import test from 'node:test'

import { createFxTable } from '../src/server/market-data/fx.js'

const table = createFxTable([
  { currency: 'USD', date: '2026-01-02', per_eur: 1.1 },
  { currency: 'USD', date: '2026-01-05', per_eur: 1.2 },
  { currency: 'GBP', date: '2026-01-02', per_eur: 0.8 }
])

test('a rate is one euro in the currency, crossed through the euro', () => {
  assert.equal(table.rate('EUR', 'EUR'), 1)
  assert.equal(table.rate('USD', 'USD', '2026-01-02'), 1)
  assert.equal(table.convert(110, 'USD', 'EUR', '2026-01-02'), 100)
  assert.equal(table.convert(100, 'EUR', 'USD', '2026-01-02'), 110.00000000000001)
  assert.ok(Math.abs(table.convert(80, 'GBP', 'USD', '2026-01-02') - 110) < 1e-9)
})

test('a day without a rate uses the last earlier one, or the first', () => {
  assert.equal(table.rate('EUR', 'USD', '2026-01-04'), 1.1)
  assert.equal(table.rate('EUR', 'USD', '2026-01-05'), 1.2)
  assert.equal(table.rate('EUR', 'USD', '2025-06-01'), 1.1)
  assert.equal(table.rate('EUR', 'USD'), 1.2)
})

test('an unknown currency has no rate', () => {
  assert.equal(table.rate('CHF', 'EUR'), null)
  assert.equal(table.convert(1, 'EUR', 'CHF'), null)
  assert.equal(table.has('CHF'), false)
  assert.deepEqual(table.currencies(), ['EUR', 'GBP', 'USD'])
})
