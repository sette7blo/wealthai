import assert from 'node:assert/strict'
import test from 'node:test'

import { compareCard, comparePost } from '../../src/client/holdings/compare-card.js'
import type { ComparedCompany } from '../../src/client/shared/compare-api.js'
import type { Checklist } from '../../src/client/shared/owner-api.js'

const spread = (average: number, years = 4) => ({ average, lowest: average - 0.05, years })
const company = (over: Partial<ComparedCompany>): ComparedCompany => ({
  assetId: 1, symbol: 'AAA', name: 'Aaa Inc.', sector: null, country: null, currency: 'USD', hasFigures: true, financial: false, periodEnds: [],
  returnOnEquity: spread(0.2), returnOnCapital: spread(0.15), grossMargin: spread(0.4), netMargin: spread(0.1), revenueGrowth: 0.1, earningsGrowth: 2.8,
  retainedEarnings: 0.1, debtToEquity: 0.5, interestCover: 9, price: 10, priceEarnings: 20, earningsYield: 0.05, ownerEarningsYield: 0.04,
  valueEstimate: null, marginOfSafety: null, valueReview: null, checklist: null, ...over
})
const bank = (over: Partial<ComparedCompany>): ComparedCompany => company({ financial: true, returnOnCapital: null, grossMargin: null, netMargin: null, revenueGrowth: null, debtToEquity: null, interestCover: null, ownerEarningsYield: null, ...over })
const years = [2022, 2023, 2024, 2025]
const off = { value: false, tests: false }
const labels = (card: ReturnType<typeof compareCard>): string[] => card.groups.flatMap((group) => group.rows.map((row) => row.label))

test('a shared comparison has the main figures, the best in bold, and no growth rate', () => {
  const card = compareCard({ years, companies: [company({}), company({ symbol: 'BBB', returnOnEquity: spread(0.3), priceEarnings: 25 })] }, off)
  assert.deepEqual(labels(card), ['Return on equity', 'Return on invested capital', 'Gross margin', 'Net margin', 'Debt to equity', 'Price to earnings', 'Owner earnings yield'])
  assert.deepEqual(card.groups[0].rows[0].cells.map((cell) => cell.best), [false, true])
  assert.match(card.groups[0].rows[0].cells[0].sub ?? '', /^lowest/)
  assert.deepEqual(card.groups[1].rows[0].cells.map((cell) => cell.best), [true, false])
})

test('two banks lose the rows neither has; one bank shows a dash', () => {
  assert.deepEqual(labels(compareCard({ years, companies: [bank({}), bank({ symbol: 'BBB' })] }, off)), ['Return on equity', 'Price to earnings', 'Earnings yield'])
  const mixed = compareCard({ years, companies: [company({}), bank({ symbol: 'BBB' })] }, off)
  assert.equal(mixed.groups[0].rows.find((row) => row.label === 'Debt to equity')?.cells[1].text, '—')
})

test('an average over fewer years than the card says so', () => {
  const card = compareCard({ years, companies: [company({ netMargin: spread(0.1, 2) }), company({})] }, off)
  assert.deepEqual(card.groups[0].rows.find((row) => row.label === 'Net margin')?.cells.map((cell) => cell.sub), ['2 years', null])
})

test('your value and tests are on the card only when asked', () => {
  const checklist = { stages: [{ tests: [{ passed: true }, { passed: false }, { passed: null }] }] } as unknown as Checklist
  const companies = [company({ valueEstimate: 12, marginOfSafety: 0.17, checklist }), company({ symbol: 'BBB', valueEstimate: 8, marginOfSafety: -0.25 })]
  assert.ok(!compareCard({ years, companies }, off).groups.some((group) => group.label === 'My view'))
  const [value, tests] = compareCard({ years, companies }, { value: true, tests: true }).groups[2].rows
  assert.match(value.cells[0].text, /below$/)
  assert.match(value.cells[1].text, /above$/)
  assert.deepEqual([tests.cells[0].text, tests.cells[0].sub, tests.cells[1].text], ['1 of 3', '1 unknown', '—'])
})

test('the post names the companies by cashtag and says what is unknown', () => {
  const post = comparePost(compareCard({ years, companies: [company({}), company({ symbol: '0992.HK', name: 'Lenovo', returnOnEquity: null })] }, off))
  assert.match(post, /^\$AAA and Lenovo side by side\./)
  assert.match(post, /Average return on equity: AAA .*%, 0992\.HK unknown\./)
  assert.match(post, /fiscal 2022 to 2025\. My notes, not advice\.$/)
})
