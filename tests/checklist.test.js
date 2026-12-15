import { test } from 'node:test'
import assert from 'node:assert/strict'

import { checklist } from '../src/server/portfolio/checklist.js'
import { businessYears } from '../src/server/portfolio/owner.js'
import { fakeProviders, withApp } from './helpers/app.js'

const results = (list) => Object.fromEntries(list.tests.map((test) => [test.key, test.passed]))

// A year with what the business tests need; debt and interest optional.
const year = (periodEnd, { revenue = 1000, netIncome = 200, equity = 1000, debt, ebit = 300, interest = 10, pretax = 290, tax = 70, ...rest } = {}) =>
  ({ periodEnd, figures: { revenue, netIncome, equity, ...(debt === undefined ? {} : { longTermDebt: debt }), operatingEarnings: ebit, interestExpense: interest, pretaxIncome: pretax, incomeTax: tax, ...rest } })

test('a strong business passes all six tests, in the guide\'s order', () => {
  const years = businessYears([year('2025-12-31', { debt: 300 }), year('2024-12-31', { debt: 300 }), year('2023-12-31')])
  const list = checklist(years, { earningsYield: 0.06, ownerEarningsYield: 0.05 }, 0.042)
  assert.equal(list.passed, 6)
  assert.deepEqual(list.tests.map((t) => t.key), ['earningsYield', 'ownerEarningsYield', 'debt', 'returnOnEquity', 'returnOnCapital', 'profitable'])
})

test('return on invested capital: operating earnings less the year\'s tax, over debt plus equity', () => {
  const [one] = businessYears([year('2025-12-31', { debt: 500, ebit: 300, pretax: 280, tax: 70 })])
  // 300 less 25% tax over 1500.
  assert.ok(Math.abs(one.returnOnCapital - 0.15) < 1e-12)
  assert.equal(one.interestCover, 30)
  // A loss before tax pays none; no operating earnings, or no capital, is unknown.
  assert.equal(businessYears([year('2025-12-31', { ebit: -100, pretax: -120, tax: 5 })])[0].returnOnCapital, -0.1)
  assert.equal(businessYears([year('2025-12-31', { ebit: null })])[0].returnOnCapital, null)
  assert.equal(businessYears([year('2025-12-31', { equity: -100, debt: 50 })])[0].returnOnCapital, null)
  // Expedia-like: buybacks and debt make a high return on equity; on all the capital it is low.
  const thin = businessYears([year('2025-12-31', { netIncome: 170, equity: 130, debt: 620, ebit: 190, pretax: 160, tax: 40 }), year('2024-12-31', { netIncome: 120, equity: 160, debt: 620, ebit: 110, pretax: 90, tax: 20 })])
  const judged = results(checklist(thin, {}, 0.04))
  assert.deepEqual([judged.returnOnEquity, judged.returnOnCapital, judged.debt], [true, false, false])
})

test('every year must reach 15%: the lowest year is the figure, with the average', () => {
  const byKey = (list) => Object.fromEntries(list.tests.map(({ key, ...rest }) => [key, rest]))
  const dip = byKey(checklist(businessYears([year('2025-12-31', { netIncome: 200 }), year('2024-12-31', { netIncome: 140 })]), {}, 0.04))
  assert.deepEqual(dip.returnOnEquity, { passed: false, value: 0.14, average: 0.17, years: 2 })
  // One year is not enough; without years (TMX), today's return.
  assert.equal(results(checklist(businessYears([year('2025-12-31')]), {}, 0.04)).returnOnEquity, null)
  assert.equal(results(checklist([], { returnOnEquity: 0.2 }, 0.04)).returnOnEquity, true)
  // Owing more than it owns fails.
  assert.deepEqual(byKey(checklist(businessYears([year('2025-12-31', { equity: -5 })]), {}, 0.04)).returnOnEquity, { passed: false, value: null, owing: true })
})

test('debt: below 0.5 passes, up to 1.5 with interest covered 4 times, above fails', () => {
  const debt = (ratio, cover) => checklist(businessYears([year('2025-12-31', { debt: ratio * 1000, ebit: cover === null ? 300 : cover * 10, interest: cover === null ? null : 10 })]), {}, 0.04).tests.find((t) => t.key === 'debt')
  assert.deepEqual(debt(0.4, null), { key: 'debt', passed: true, value: 0.4, cover: null })
  assert.equal(debt(1.0, 5).passed, true)
  assert.equal(debt(1.0, 4).passed, true)
  assert.equal(debt(1.0, 3.9).passed, false)
  assert.deepEqual(debt(1.0, null), { key: 'debt', passed: null, value: 1, cover: null, reason: 'figures' })
  assert.equal(debt(1.6, 50).passed, false)
  // Without years, today's ratio; a bank or insurer is not judged; owing fails.
  assert.equal(results(checklist([], { debtToEquity: 0.3 }, 0.04)).debt, true)
  assert.equal(results(checklist([], { debtToEquity: 1 }, 0.04)).debt, null)
  const bank = checklist(businessYears([year('2025-12-31', { debt: 5000 }), year('2024-12-31', { debt: 5000 })]), {}, 0.04, 'Financials')
  assert.deepEqual(bank.tests.filter((t) => ['debt', 'returnOnCapital'].includes(t.key)), [{ key: 'debt', passed: null, reason: 'financial' }, { key: 'returnOnCapital', passed: null, reason: 'financial' }])
  assert.deepEqual(checklist(businessYears([year('2025-12-31', { equity: -5 })]), {}, 0.04).tests.find((t) => t.key === 'debt'), { key: 'debt', passed: false, value: null, owing: true })
})

test('one-time items and missing figures are judged as the tests say', () => {
  // Transat-like: a one-time gain makes 2025 look profitable.
  const owing = businessYears([
    { periodEnd: '2025-10-31', figures: { revenue: 3400, netIncome: 242, normalizedIncome: -96, equity: -645, longTermDebt: 200 } },
    { periodEnd: '2024-10-31', figures: { revenue: 3300, netIncome: -114, normalizedIncome: -120, equity: -889 } }
  ])
  assert.deepEqual(results(checklist(owing, { earningsYield: -1.4, ownerEarningsYield: 0.86 }, 0.042)),
    { earningsYield: false, ownerEarningsYield: true, debt: false, returnOnEquity: false, returnOnCapital: null, profitable: false })
  // No bond yield: the yields are unknown, and say why.
  const unknown = checklist(owing, { earningsYield: 0.1, ownerEarningsYield: 0.1 }, null)
  assert.deepEqual(unknown.tests[0], { key: 'earningsYield', passed: null, value: 0.1, against: null, reason: 'bond' })
  assert.equal(results(checklist(businessYears([year('2025-12-31')]), {}, 0.04)).profitable, null)
})

test('the watchlist sorts by tests passed, then earnings yield, with the bond yield it used', () => {
  const strong = { source: 'nasdaq', currency: 'USD', current: { marketValue: 2000 }, years: [
    { periodEnd: '2025-12-31', figures: { revenue: 120, netIncome: 30, equity: 100, longTermDebt: 10, operatingCashFlow: 40, capitalExpenditures: -5, stockIssuedOrBought: -5 } },
    { periodEnd: '2024-12-31', figures: { revenue: 100, netIncome: 25, equity: 100 } }] }
  const cheap = { source: 'tmx', currency: 'CAD', years: [], current: { shares: 10, eps: 5, debtToEquity: 2 } }
  const providers = fakeProviders({
    closes: { AAPL: [{ date: '2026-12-07', close: 20 }], 'MFC.TO': [{ date: '2026-12-07', close: 20 }], 'VWCE.DE': [{ date: '2026-12-07', close: 100 }] },
    rates: [{ currency: 'USD', date: '2026-01-01', perEur: 1 }, { currency: 'CAD', date: '2026-01-01', perEur: 1.5 }],
    financials: { AAPL: strong, 'MFC.TO': cheap },
    bond: { date: '2026-12-07', value: 0.042 }
  })
  return withApp({ providers }, async ({ ok, server }) => {
    for (const providerId of ['MFC.TO', 'AAPL', 'VWCE.DE']) {
      const asset = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId })).asset
      await ok('PATCH', `/api/assets/${asset.id}`, { watched: true })
    }
    await server.refreshMarketData()
    const { rows, bondYield } = await ok('GET', '/api/portfolio/watchlist')
    assert.deepEqual(bondYield, { date: '2026-12-07', value: 0.042 })
    // MFC earns 25% for its price but passes 1 test (its debt is 2x); AAPL earns 1.5% and passes 3:
    // debt, return on equity and profitable (no operating earnings, so return on capital is unknown).
    assert.deepEqual(rows.map((row) => [row.asset.symbol, row.checklist?.passed ?? null]), [['AAPL', 3], ['MFC.TO', 1], ['VWCE.DE', null]])
    const view = await ok('GET', `/api/portfolio/assets/${rows[0].asset.id}/owner`)
    assert.equal(view.checklist.passed, 3)
    assert.deepEqual(view.bondYield, { date: '2026-12-07', value: 0.042 })
  })
})
