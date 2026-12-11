import assert from 'node:assert/strict'
import test from 'node:test'

import { positionLines } from '../../src/client/assets/position.js'
import type { Holding } from '../../src/client/shared/wealth-api.js'

const holding = (fields: Partial<Holding>): Holding => ({ quantity: 5, costBase: 1000, unrealizedBase: -100, realizedBase: 0, dividendsBase: 0, ...fields } as Holding)

test('a held position shows its price change; selling and dividends only when there are some', () => {
  assert.deepEqual(positionLines(holding({}), 'CAD').map((line) => line.label), ['Price change on what you hold'])
  const all = positionLines(holding({ realizedBase: 40, dividendsBase: 12.5 }), 'CAD')
  assert.deepEqual(all.map((line) => line.value), [-100, 40, 12.5])
})

test('a sold-out position has no price change line', () => {
  assert.deepEqual(positionLines(holding({ quantity: 0, unrealizedBase: 0, realizedBase: -25 }), 'CAD').map((line) => line.label), ['Gains from selling, less fees'])
})
