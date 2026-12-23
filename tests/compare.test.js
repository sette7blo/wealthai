import assert from 'node:assert/strict'
import test from 'node:test'

import { compareView } from '../src/server/adviser/views.js'
import { compareCompanies, yearCovered } from '../src/server/portfolio/compare.js'
import { fakeProviders, withApp } from './helpers/app.js'

const year = (periodEnd, over = {}) => ({ periodEnd, revenue: 100, netIncome: 10, normalizedIncome: null, returnOnEquity: 0.2, returnOnCapital: 0.15, grossMargin: 0.5, netMargin: 0.1, debtToEquity: 0.4, interestCover: 8, dividendsPaid: null, sharesOutstanding: null, ...over })
const view = (id, years, over = {}) => ({
  asset: { id, symbol: `C${id}`, name: `Company ${id}`, sector: 'Industrials', country: 'Canada', currency: 'CAD', ...over },
  price: 50, valueEstimate: null, marginOfSafety: null, valueReview: null, checklist: null,
  figures: years && { years, current: { priceEarnings: 10, earningsYield: 0.1, ownerEarningsYield: null }, retainedEarnings: { noDividends: true } }
})

test('a fiscal year is matched by the calendar year it mostly covers', () => {
  assert.deepEqual(['2025-12-31', '2026-01-31', '2026-03-31', '2026-06-30', '2026-10-31', '2025-09-27'].map(yearCovered), [2025, 2025, 2025, 2025, 2026, 2025])
})

test('averages use only the years all of them have, without a gap', () => {
  const a = view(1, [year('2025-12-31', { returnOnEquity: 0.3 }), year('2024-12-31', { returnOnEquity: 0.1 }), year('2023-12-31', { returnOnEquity: 0.9 })])
  const b = view(2, [year('2026-03-31'), year('2025-03-31', { grossMargin: null })])
  const { years, companies } = compareCompanies([a, b])
  assert.deepEqual(years, [2024, 2025])
  assert.deepEqual(companies[0].returnOnEquity, { average: 0.2, lowest: 0.1, years: 2 })
  assert.deepEqual(companies[1].periodEnds, ['2026-03-31', '2025-03-31'])
  assert.equal(companies[1].grossMargin.years, 1)
  // 2024 missing from one: 2023 is not joined to 2025.
  const c = view(3, [year('2025-12-31'), year('2023-12-31')])
  assert.deepEqual(compareCompanies([a, c]).years, [2025])
  // Nothing in common: no averages, today's figures stay.
  const old = compareCompanies([a, view(4, [year('2019-12-31')])])
  assert.deepEqual([old.years, old.companies[0].returnOnEquity, old.companies[0].debtToEquity, old.companies[0].priceEarnings], [[], null, null, 10])
})

test('growth is a rate a year, and unknown from or to a loss', () => {
  const years = (first, last) => [year('2025-12-31', { netIncome: last, revenue: 121 }), year('2024-12-31'), year('2023-12-31', { netIncome: first, revenue: 100 })]
  const [ok, loss] = compareCompanies([view(1, years(100, 144)), view(2, years(-5, 10))]).companies
  assert.ok(Math.abs(ok.earningsGrowth - 0.2) < 1e-9 && Math.abs(ok.revenueGrowth - 0.1) < 1e-9)
  assert.equal(loss.earningsGrowth, null)
})

test('one without figures is named and does not hide the others; a bank has no debt figure', () => {
  const result = compareCompanies([view(1, [year('2025-12-31')], { sector: 'Financials' }), view(2, null), view(3, [year('2025-12-31')])])
  assert.deepEqual(result.years, [2025])
  assert.deepEqual([result.companies[0].debtToEquity, result.companies[0].returnOnCapital, result.companies[0].netMargin, result.companies[2].debtToEquity], [null, null, null, 0.4])
  assert.equal(result.companies[1].returnOnEquity, null)
  const told = compareView(result)
  assert.deepEqual(told.withoutFigures, ['C2'])
  assert.equal(told.companies[1].returnOnEquity, null)
})

test('two to four different companies, by id', () => withApp({ providers: fakeProviders({
  closes: { AAPL: [{ date: '2026-12-07', close: 200 }], TM: [{ date: '2026-12-07', close: 100 }] },
  rates: [{ currency: 'USD', date: '2026-12-07', perEur: 2 }],
  financials: { AAPL: { source: 'nasdaq', currency: 'USD', years: [{ periodEnd: '2025-09-30', figures: { netIncome: 50, equity: 100, revenue: 200 } }], current: {} } }
}) }, async ({ api, ok }) => {
  const ids = []
  for (const providerId of ['AAPL', 'TM']) ids.push((await ok('POST', '/api/assets', { provider: 'yahoo', providerId })).asset.id)
  for (const id of ids) await ok('PATCH', `/api/assets/${id}`, { watched: true })
  await ok('POST', '/api/market-data/refresh', {})
  const { years, companies } = await ok('GET', `/api/portfolio/compare?assets=${ids.join(',')}`)
  assert.deepEqual([years, companies.map((company) => company.hasFigures), companies[0].returnOnEquity.average, companies[1].price], [[2025], [true, false], 0.5, 100])
  for (const wrong of ['', `${ids[0]}`, `${ids[0]},${ids[0]}`, 'x,y', '1,2,3,4,5']) assert.equal((await api('GET', `/api/portfolio/compare?assets=${wrong}`)).status, 400, wrong)
  assert.equal((await api('GET', `/api/portfolio/compare?assets=${ids[0]},999`)).status, 404)
}))
