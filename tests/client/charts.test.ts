import assert from 'node:assert/strict'
import test from 'node:test'

import { foldSlices } from '../../src/client/shared/charts.js'

const slice = (key: string, share: number) => ({ key, label: key, valueBase: share * 100, share })

test('slices keep fixed colours and fold past five into Other', () => {
  const five = foldSlices([slice('a', 0.4), slice('b', 0.3), slice('c', 0.1), slice('d', 0.1), slice('e', 0.1)])
  assert.deepEqual(five.map((entry) => entry.color), ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)'])
  const seven = foldSlices([slice('a', 0.4), slice('b', 0.2), slice('c', 0.1), slice('d', 0.1), slice('e', 0.1), slice('f', 0.05), slice('g', 0.05)])
  assert.equal(seven.length, 5)
  assert.equal(seven[4].label, 'Other (3)')
  assert.equal(seven[4].color, 'var(--chart-other)')
  assert.ok(Math.abs(seven[4].share - 0.2) < 1e-9)
})
