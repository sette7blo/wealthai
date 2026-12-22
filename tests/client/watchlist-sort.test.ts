import assert from 'node:assert/strict'
import test from 'node:test'

import { byMargin, byYield, stageCount } from '../../src/client/holdings/watchlist.js'
import { checkFigure } from '../../src/client/shared/check-box.js'
import type { CheckTest, WatchRow } from '../../src/client/shared/owner-api.js'

const row = (symbol: string, marginOfSafety: number | null): WatchRow => ({ asset: { symbol }, marginOfSafety } as WatchRow)

test('by your value: deepest discount first, then above it, then no value in the order given', () => {
  const rows = [row('MFC', null), row('AMZN', 0.029), row('SPCX', -0.81), row('TSLA', null), row('LNVGY', 0.419), row('DOL', -0.239)]
  assert.deepEqual(byMargin(rows).map((entry) => entry.asset.symbol), ['LNVGY', 'AMZN', 'DOL', 'SPCX', 'MFC', 'TSLA'])
})

test('by earnings yield: most first, a loss after every profit, then none in the order given', () => {
  const rows = [['BCE', 0.111], ['VFV', null], ['TRZ', -1.4], ['TM', 0.091], ['XMR', null]].map(([symbol, earningsYield]) => ({ asset: { symbol }, earningsYield } as WatchRow))
  assert.deepEqual(byYield(rows).map((entry) => entry.asset.symbol), ['BCE', 'TM', 'TRZ', 'VFV', 'XMR'])
})

test('a stage counts the tests that pass out of those judged', () => {
  const tests = (...passed: Array<boolean | null>): CheckTest[] => passed.map((value) => ({ key: 'debt', passed: value }))
  assert.deepEqual(stageCount(tests(true, false, null, true)), { passed: 2, judged: 4 })
  // A test not judged for a bank or insurer, or over equity below zero, is in neither number.
  assert.deepEqual(stageCount([...tests(true, true), { key: 'debt', passed: null, reason: 'financial' }, { key: 'returnOnEquity', passed: null, owing: true, reason: 'equity' }]), { passed: 2, judged: 2 })
})

test('equity below zero reads as not meaningful, and debt shows the cover it was judged on', () => {
  assert.equal(checkFigure({ key: 'returnOnEquity', passed: null, owing: true, reason: 'equity' }), 'Not meaningful: equity below zero')
  assert.equal(checkFigure({ key: 'debt', passed: true, value: null, cover: 6, owing: true }), 'Equity below zero, interest covered 6.0x')
  assert.equal(checkFigure({ key: 'debt', passed: null, value: null, cover: null, owing: true, reason: 'figures' }), 'Equity below zero, interest cover unknown')
  assert.equal(checkFigure({ key: 'debt', passed: true, value: null, cover: 500, unreported: true }), 'No debt reported, interest covered 500.0x')
  assert.equal(checkFigure({ key: 'belowValue', passed: false, value: 0.12, wanted: 0.25 }), '12.0% below your value; you want 25%')
  assert.equal(checkFigure({ key: 'belowValue', passed: false, value: -0.05, wanted: 0.25 }), '5.0% above your value; you want 25% below')
  assert.equal(checkFigure({ key: 'belowValue', passed: true, value: 0.3 }), '30.0% below your value')
})
