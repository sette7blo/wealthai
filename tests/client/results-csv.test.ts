import assert from 'node:assert/strict'
import test from 'node:test'

import { periodsCsv } from '../../src/client/overview/results-csv.js'
import type { PeriodFigures, Periods } from '../../src/client/shared/wealth-api.js'

const figures = (period: string, realized: number): PeriodFigures => ({ period, realized, dividendsGross: 5, withheld: 0.75, dividends: 4.25, income: 1, tradingFees: 2.5, accountFees: 3, fees: 5.5 })

test('the CSV has one row a period, a total and plain numbers', () => {
  const data: Periods = { baseCurrency: 'EUR', currency: 'CAD', group: 'year', from: null, to: null, warnings: [], periods: [{ ...figures('2026', 1234.5), assets: [] }, { ...figures('2025', -10), assets: [] }], totals: figures('total', 1224.5) }
  const lines = periodsCsv(data).trim().split('\n')
  assert.equal(lines[0], 'Period,Realized (CAD),Dividends gross (CAD),Withheld (CAD),Dividends net (CAD),Interest and rewards (CAD),Trading fees (CAD),Account fees (CAD)')
  assert.equal(lines[1], '2026,1234.50,5.00,0.75,4.25,1.00,2.50,3.00')
  assert.equal(lines[2], '2025,-10.00,5.00,0.75,4.25,1.00,2.50,3.00')
  assert.equal(lines[3].split(',')[0], 'Total')
  assert.equal(lines.length, 4)
})
