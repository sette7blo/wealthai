import assert from 'node:assert/strict'
import test from 'node:test'

import { mainRows, yearGroups } from '../../src/client/assets/business.js'
import type { BusinessYear } from '../../src/client/shared/owner-api.js'

const blank: BusinessYear = {
  periodEnd: '2025-12-31', revenue: null, netIncome: null, normalizedIncome: null, equity: null, debt: null, operatingCashFlow: null, capitalExpenditures: null,
  maintenanceSpending: null, depreciation: null, workingCapitalChange: null, leasePayments: null, ownerEarnings: null, boughtBack: null, dividendsPaid: null,
  sharesOutstanding: null, returnOnEquity: null, returnOnCapital: null, interestCover: null, grossMargin: null, netMargin: null, debtToEquity: null
}
const names = (years: BusinessYear[], financial = false): string[] => mainRows(yearGroups(years), years, financial).map(([label]) => label)

test('the main rows are those with a figure, net income beside what is before one-time items', () => {
  const years = [{ ...blank, periodEnd: '2026-10-31', revenue: 3.5e9, netIncome: -358e6 }, { ...blank, revenue: 3.4e9, netIncome: 242e6, normalizedIncome: -96e6, netMargin: -0.03 }]
  assert.deepEqual(names(years), ['Revenue', 'Net income', 'Before one-time items', 'Net margin'])
  assert.deepEqual(names([blank]), [])
})

test('a bank or insurer shows what it earned and paid out, not its debt or margins', () => {
  const years = [{ ...blank, revenue: 1, netIncome: 1, returnOnEquity: 0.1, netMargin: 0.2, debtToEquity: 3, boughtBack: 1, dividendsPaid: 1, sharesOutstanding: 1 }]
  assert.deepEqual(names(years, true), ['Net income', 'Return on equity', 'Bought back', 'Dividends paid', 'Shares at year end'])
})

test('every row is in one group, and amounts leave the currency to the heading', () => {
  const years = [{ ...blank, normalizedIncome: 1, leasePayments: 1, workingCapitalChange: -182_800_000 }]
  const rows = yearGroups(years).flatMap(([, group]) => group)
  assert.equal(rows.length, 18)
  assert.equal(new Set(rows.map(([label]) => label)).size, 18)
  assert.equal(yearGroups([blank]).flatMap(([, group]) => group).length, 16)
  assert.match(rows.find(([label]) => label === 'Working capital')![1](years[0]), /^-183/)
})
