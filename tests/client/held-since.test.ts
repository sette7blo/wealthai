import assert from 'node:assert/strict'
import test from 'node:test'

import { heldFor, heldSince } from '../../src/client/transactions/held-since.js'
import type { Transaction } from '../../src/client/shared/wealth-api.js'

let next = 1
const tx = (type: string, date: string, quantity: number, accountId = 1, assetId = 7): Transaction =>
  ({ id: next++, accountId, assetId, type, date, quantity, price: 10, amount: 0, fee: 0, currency: 'USD', note: null, imported: false } as Transaction)

test('held since the first buy of the current holding, not a later one', () => {
  const rows = [tx('buy', '2021-03-04', 5), tx('buy', '2023-06-01', 5)]
  assert.equal(heldSince(rows, 1, 7, { date: '2026-12-12' }), '2021-03-04')
})

test('a full sale and a buy back start a new holding', () => {
  const rows = [tx('buy', '2019-01-10', 5), tx('sell', '2020-02-01', 5), tx('buy', '2024-05-20', 3)]
  assert.equal(heldSince(rows, 1, 7, { date: '2026-12-12' }), '2024-05-20')
})

test('another account, a later date and the sale being edited do not count', () => {
  const sale = tx('sell', '2025-01-01', 2)
  const rows = [tx('buy', '2018-01-01', 9, 2), tx('buy', '2022-01-01', 2), sale, tx('buy', '2025-06-01', 1)]
  assert.equal(heldSince(rows, 1, 7, { date: '2025-01-01', id: sale.id }), '2022-01-01')
  assert.equal(heldSince(rows, 1, 7, { date: '2021-12-31' }), null)
})

test('a split keeps the holding; nothing held gives nothing', () => {
  assert.equal(heldSince([tx('buy', '2020-01-01', 1), tx('split', '2022-01-01', 2), tx('sell', '2023-01-01', 1)], 1, 7, { date: '2026-01-01' }), '2020-01-01')
  assert.equal(heldSince([tx('buy', '2020-01-01', 1), tx('sell', '2021-01-01', 1)], 1, 7, { date: '2026-01-01' }), null)
})

test('the time held reads in years, months or less', () => {
  assert.equal(heldFor('2021-03-04', '2026-12-12'), '5 years')
  assert.equal(heldFor('2026-04-15', '2026-12-12'), '7 months')
  assert.equal(heldFor('2026-11-20', '2026-12-12'), 'less than a month')
  assert.equal(heldFor('2025-12-13', '2026-12-12'), '11 months')
})
