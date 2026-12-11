import assert from 'node:assert/strict'
import test from 'node:test'

import { ownedRows } from '../../src/client/overview/owned.js'
import type { Summary } from '../../src/client/shared/wealth-api.js'

const summary = (cashBase: number, values: Array<[string, number | null]>): Summary => ({
  summary: { valueBase: cashBase + values.reduce((sum, [, value]) => sum + (value ?? 0), 0), cashBase },
  holdings: values.map(([symbol, valueBase]) => ({ asset: { symbol }, valueBase }))
} as unknown as Summary)

test('what you own lists the largest with cash among them, and the shares add up to the whole', () => {
  const owned = ownedRows(summary(300, [['A', 400], ['B', 200], ['C', 100]]))
  assert.deepEqual(owned.rows.map((row) => row.asset?.symbol ?? 'cash'), ['A', 'cash', 'B', 'C'])
  assert.equal(owned.rows.reduce((sum, row) => sum + row.share, 0).toFixed(9), '1.000000000')
  assert.equal(owned.more, 0)
})

test('what does not fit is counted with its share; unpriced holdings and no cash are left out', () => {
  const owned = ownedRows(summary(0, [['A', 500], ['B', 300], ['C', 150], ['D', 50], ['E', null]]), 2)
  assert.deepEqual(owned.rows.map((row) => row.asset?.symbol), ['A', 'B'])
  assert.equal(owned.more, 2)
  assert.equal(owned.moreShare.toFixed(9), '0.200000000')
})
