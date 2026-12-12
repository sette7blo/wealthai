import assert from 'node:assert/strict'
import test from 'node:test'

import { byMargin } from '../../src/client/holdings/watchlist.js'
import type { WatchRow } from '../../src/client/shared/owner-api.js'

const row = (symbol: string, marginOfSafety: number | null): WatchRow => ({ asset: { symbol }, marginOfSafety } as WatchRow)

test('by your value: deepest discount first, then above it, then no value in the order given', () => {
  const rows = [row('MFC', null), row('AMZN', 0.029), row('SPCX', -0.81), row('TSLA', null), row('LNVGY', 0.419), row('DOL', -0.239)]
  assert.deepEqual(byMargin(rows).map((entry) => entry.asset.symbol), ['LNVGY', 'AMZN', 'DOL', 'SPCX', 'MFC', 'TSLA'])
})
