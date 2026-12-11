import assert from 'node:assert/strict'
import test from 'node:test'

import { fundFees } from '../../src/client/overview/return-panel.js'
import type { Summary } from '../../src/client/shared/wealth-api.js'

const holding = (symbol: string, kind: string, valueBase: number | null, mer: number | null): Summary['holdings'][number] =>
  ({ asset: { symbol, kind, mer }, valueBase } as unknown as Summary['holdings'][number])

test('fund fees are each fund\'s MER on today\'s value; funds without one are named', () => {
  const fees = fundFees([holding('VCN.TO', 'etf', 2000, 0.05), holding('XYZ', 'fund', 1000, 1.2), holding('AAPL', 'stock', 5000, null), holding('HHIS.TO', 'etf', 3000, null)])
  assert.equal(Math.round(fees.yearly * 100) / 100, 13)
  assert.deepEqual(fees.missing, ['HHIS.TO'])
})
