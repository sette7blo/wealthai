import { test } from 'node:test'
import assert from 'node:assert/strict'

import { checklist, stagesPassed } from '../src/server/portfolio/checklist.js'
import { businessYears } from '../src/server/portfolio/owner.js'
import { fakeProviders, withApp } from './helpers/app.js'

const all = (list) => list.stages.flatMap((stage) => stage.tests)
const results = (list) => Object.fromEntries(all(list).map((test) => [test.key, test.passed]))
const stages = (list) => Object.fromEntries(list.stages.map((stage) => [stage.key, stage.passed]))

// A year with what the business tests need; debt and interest optional.
const year = (periodEnd, { revenue = 1000, netIncome = 200, equity = 1000, debt, ebit = 300, interest = 10, pretax = 290, tax = 70, ...rest } = {}) =>
  ({ periodEnd, figures: { revenue, netIncome, equity, ...(debt === undefined ? {} : { longTermDebt: debt }), operatingEarnings: ebit, interestExpense: interest, pretaxIncome: pretax, incomeTax: tax, ...rest } })

test('a strong business at a fair price passes both stages, in the guide\'s order', () => {
  const years = businessYears([year('2025-12-31', { debt: 300 }), year('2024-12-31', { debt: 300 }), year('2023-12-31')])
  const list = checklist(years, { earningsYield: 0.06, ownerEarningsYield: 0.05 }, 0.042, null, 0.3)
  assert.deepEqual(list.stages.map((stage) => [stage.key, stage.passed, stage.tests.map((t) => t.key)]), [
    ['business', true, ['returnOnEquity', 'returnOnCapital', 'debt', 'profitable']],
    ['price', true, ['earningsYield', 'ownerEarningsYield', 'belowValue']]
  ])
  assert.equal(stagesPassed(list), 2)
})

test('a stage passes when every test passes, fails when any fails, and is unknown otherwise', () => {
  const years = businessYears([year('2025-12-31', { debt: 100 }), year('2024-12-31', { debt: 100 })])
  // Above your value: the price fails; the business still passes.
  const dear = checklist(years, { earningsYield: 0.06, ownerEarningsYield: 0.05 }, 0.042, null, -0.1)
  assert.deepEqual(stages(dear), { business: true, price: false })
  assert.equal(stagesPassed(dear), 1)
  // No value set: that test, and so the price, is unknown.
  const unset = checklist(years, { earningsYield: 0.06, ownerEarningsYield: 0.05 }, 0.042)
  assert.deepEqual(all(unset).find((t) => t.key === 'belowValue'), { key: 'belowValue', passed: null, value: null, wanted: 0.25, reason: 'value' })
  assert.deepEqual(stages(unset), { business: true, price: null })
  assert.equal(stagesPassed(unset), 1)
  // One unknown business test (one year only) and no failure: unknown, and the funnel stops there.
  const short = checklist(businessYears([year('2025-12-31', { debt: 100 })]), { earningsYield: 0.06, ownerEarningsYield: 0.05 }, 0.042, null, 0.3)
  assert.deepEqual(stages(short), { business: null, price: true })
  assert.equal(stagesPassed(short), 0)
  // A failure beats an unknown.
  const weak = checklist(businessYears([year('2025-12-31', { netIncome: 50 }), year('2024-12-31')]), {}, 0.042)
  assert.equal(stages(weak).business, false)
  assert.equal(stagesPassed(null), -1)
  // A bank or insurer: debt and invested capital are left out, so it can pass.
  const bank = checklist(businessYears([year('2025-12-31', { debt: 5000 }), year('2024-12-31', { debt: 5000 })]), {}, 0.04, 'Financials')
  assert.equal(stages(bank).business, true)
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
  const byKey = (list) => Object.fromEntries(all(list).map(({ key, ...rest }) => [key, rest]))
  const dip = byKey(checklist(businessYears([year('2025-12-31', { netIncome: 200 }), year('2024-12-31', { netIncome: 140 })]), {}, 0.04))
  assert.deepEqual(dip.returnOnEquity, { passed: false, value: 0.14, average: 0.17, years: 2 })
  // One year is not enough; without years (TMX), today's return.
  assert.equal(results(checklist(businessYears([year('2025-12-31')]), {}, 0.04)).returnOnEquity, null)
  assert.equal(results(checklist([], { returnOnEquity: 0.2 }, 0.04)).returnOnEquity, true)
  // Over equity at or below zero, a return means nothing: not judged.
  assert.deepEqual(byKey(checklist(businessYears([year('2025-12-31', { equity: -5 })]), {}, 0.04)).returnOnEquity, { passed: null, value: null, owing: true, reason: 'equity' })
})

test('debt: below 0.5 passes, up to 1.5 with interest covered 4 times, above fails', () => {
  const debt = (ratio, cover) => checklist(businessYears([year('2025-12-31', { debt: ratio * 1000, ebit: cover === null ? 300 : cover * 10, interest: cover === null ? null : 10 })]), {}, 0.04).stages[0].tests.find((t) => t.key === 'debt')
  assert.deepEqual(debt(0.4, null), { key: 'debt', passed: true, value: 0.4, cover: null })
  assert.equal(debt(1.0, 5).passed, true)
  assert.equal(debt(1.0, 4).passed, true)
  assert.equal(debt(1.0, 3.9).passed, false)
  assert.deepEqual(debt(1.0, null), { key: 'debt', passed: null, value: 1, cover: null, reason: 'figures' })
  assert.equal(debt(1.6, 50).passed, false)
  // Without years, today's ratio; a bank or insurer is not judged; equity
  // at or below zero leaves interest cover alone to judge.
  assert.equal(results(checklist([], { debtToEquity: 0.3 }, 0.04)).debt, true)
  assert.equal(results(checklist([], { debtToEquity: 1 }, 0.04)).debt, null)
  const bank = checklist(businessYears([year('2025-12-31', { debt: 5000 }), year('2024-12-31', { debt: 5000 })]), {}, 0.04, 'Financials')
  assert.deepEqual(all(bank).filter((t) => ['debt', 'returnOnCapital'].includes(t.key)), [{ key: 'returnOnCapital', passed: null, reason: 'financial' }, { key: 'debt', passed: null, reason: 'financial' }])
  const owingDebt = (cover) => checklist(businessYears([year('2025-12-31', { equity: -5, debt: 2000, ebit: cover === null ? 300 : cover * 10, interest: cover === null ? null : 10 })]), {}, 0.04).stages[0].tests.find((t) => t.key === 'debt')
  assert.deepEqual(owingDebt(6), { key: 'debt', passed: true, value: null, cover: 6, owing: true })
  assert.deepEqual(owingDebt(3), { key: 'debt', passed: false, value: null, cover: 3, owing: true })
  assert.deepEqual(owingDebt(null), { key: 'debt', passed: null, value: null, cover: null, owing: true, reason: 'figures' })
})

test('equity shrunk below zero by buybacks is not a failure: invested capital and interest cover judge', () => {
  // Home Depot-like: profitable, debt-funded buybacks, equity below zero.
  const buyer = (equity, netIncome = 200) => businessYears([
    year('2025-12-31', { equity, debt: 1500, netIncome, ebit: 320, interest: 40, pretax: 280, tax: 60 }),
    year('2024-12-31', { equity, debt: 1400, netIncome, ebit: 300, interest: 40, pretax: 260, tax: 55 }),
    year('2023-12-31', { equity: 100, debt: 1300, netIncome, ebit: 290, interest: 35, pretax: 255, tax: 55 })])
  const list = checklist(buyer(-50), { earningsYield: 0.06, ownerEarningsYield: 0.05 }, 0.042, null, 0.3)
  assert.deepEqual(results(list), { returnOnEquity: null, returnOnCapital: true, debt: true, profitable: true, earningsYield: true, ownerEarningsYield: true, belowValue: true })
  assert.deepEqual(stages(list), { business: true, price: true })
  assert.equal(stagesPassed(list), 2)
  // The same company losing money still fails.
  assert.equal(stages(checklist(buyer(-50, -20), { earningsYield: 0.06, ownerEarningsYield: 0.05 }, 0.042, null, 0.3)).business, false)
})

test('the price must be below the owner\'s value by the margin they want, 25% by default', () => {
  const years = businessYears([year('2025-12-31', { debt: 100 }), year('2024-12-31', { debt: 100 })])
  const below = (margin, wanted) => all(checklist(years, {}, 0.04, null, margin, wanted)).find((t) => t.key === 'belowValue')
  // 10% below value: fails at the default 25%, passes at 5%.
  assert.deepEqual(below(0.1), { key: 'belowValue', passed: false, value: 0.1, wanted: 0.25 })
  assert.deepEqual(below(0.1, 0.05), { key: 'belowValue', passed: true, value: 0.1, wanted: 0.05 })
  assert.equal(below(0.25).passed, true)
  // Wanting none still needs the price below the value.
  assert.equal(below(0.01, 0).passed, true)
  assert.equal(below(0, 0).passed, false)
  assert.equal(below(-0.1, 0).passed, false)
})

test('a year without a debt figure is judged on interest cover, never read as no debt', () => {
  const debtOf = (years) => all(checklist(businessYears(years), {}, 0.04)).find((t) => t.key === 'debt')
  // Ubiquiti-like: no debt rows in the latest year, interest covered 500 times.
  assert.deepEqual(debtOf([year('2025-12-31', { ebit: 5000, interest: 10 }), year('2024-12-31', { debt: 900 })]), { key: 'debt', passed: true, value: null, cover: 500, unreported: true })
  assert.equal(debtOf([year('2025-12-31', { ebit: 30, interest: 10 })]).passed, false)
  // No interest figure either, or no balance sheet: unknown.
  assert.deepEqual(debtOf([year('2025-12-31', { interest: null })]), { key: 'debt', passed: null, value: null, reason: 'figures' })
  assert.deepEqual(debtOf([year('2025-12-31', { equity: null })]), { key: 'debt', passed: null, value: null, reason: 'figures' })
})

test('one-time items and missing figures are judged as the tests say', () => {
  // Transat-like: a one-time gain makes 2025 look profitable.
  const owing = businessYears([
    { periodEnd: '2025-10-31', figures: { revenue: 3400, netIncome: 242, normalizedIncome: -96, equity: -645, longTermDebt: 200 } },
    { periodEnd: '2024-10-31', figures: { revenue: 3300, netIncome: -114, normalizedIncome: -120, equity: -889 } }
  ])
  assert.deepEqual(results(checklist(owing, { earningsYield: -1.4, ownerEarningsYield: 0.86 }, 0.042)),
    { earningsYield: false, ownerEarningsYield: true, belowValue: null, debt: null, returnOnEquity: null, returnOnCapital: null, profitable: false })
  // Equity lost to losses still fails the business, through the losses.
  assert.equal(stages(checklist(owing, { earningsYield: -1.4, ownerEarningsYield: 0.86 }, 0.042)).business, false)
  // No bond yield: the yields are unknown, and say why.
  const unknown = checklist(owing, { earningsYield: 0.1, ownerEarningsYield: 0.1 }, null)
  assert.deepEqual(all(unknown).find((t) => t.key === 'earningsYield'), { key: 'earningsYield', passed: null, value: 0.1, against: null, reason: 'bond' })
  assert.equal(results(checklist(businessYears([year('2025-12-31')]), {}, 0.04)).profitable, null)
})

test('the watchlist sorts by how far through the funnel, then earnings yield, with the bond yield it used', () => {
  const strong = { source: 'nasdaq', currency: 'USD', current: { marketValue: 2000 }, years: [
    { periodEnd: '2025-12-31', figures: { revenue: 120, netIncome: 30, equity: 100, longTermDebt: 10, operatingEarnings: 40, pretaxIncome: 38, incomeTax: 8, operatingCashFlow: 40, capitalExpenditures: -5, stockIssuedOrBought: -5 } },
    { periodEnd: '2024-12-31', figures: { revenue: 100, netIncome: 25, equity: 100, operatingEarnings: 33, pretaxIncome: 32, incomeTax: 7 } }] }
  const cheap = { source: 'tmx', currency: 'CAD', years: [], current: { shares: 10, eps: 5, debtToEquity: 2 } }
  const providers = fakeProviders({
    closes: { AAPL: [{ date: '2026-12-07', close: 20 }], 'MFC.TO': [{ date: '2026-12-07', close: 20 }], 'VWCE.DE': [{ date: '2026-12-07', close: 100 }] },
    rates: [{ currency: 'USD', date: '2026-01-01', perEur: 1 }, { currency: 'CAD', date: '2026-01-01', perEur: 1.5 }],
    financials: { AAPL: strong, 'MFC.TO': cheap },
    bond: { date: '2026-12-07', value: 0.042 }
  })
  return withApp({ providers }, async ({ ok, api, server }) => {
    for (const providerId of ['MFC.TO', 'AAPL', 'VWCE.DE']) {
      const asset = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId })).asset
      await ok('PATCH', `/api/assets/${asset.id}`, { watched: true })
    }
    await server.refreshMarketData()
    const { rows, bondYield } = await ok('GET', '/api/portfolio/watchlist')
    assert.deepEqual(bondYield, { date: '2026-12-07', value: 0.042 })
    // MFC earns 25% for its price but its debt is 2x, so it stops at the
    // business; AAPL earns 1.5% but its business passes, so it comes first.
    const reached = (row) => row.checklist?.stages.map((stage) => stage.passed) ?? null
    assert.deepEqual(rows.map((row) => [row.asset.symbol, reached(row)]), [['AAPL', [true, false]], ['MFC.TO', [false, null]], ['VWCE.DE', null]])
    const view = await ok('GET', `/api/portfolio/assets/${rows[0].asset.id}/owner`)
    assert.deepEqual(reached(view), [true, false])
    assert.deepEqual(view.bondYield, { date: '2026-12-07', value: 0.042 })
    // The margin wanted is the owner's: 10% below their value fails at the
    // default 25% and passes at 5%.
    const below = async () => {
      const test = (await ok('GET', `/api/portfolio/assets/${rows[0].asset.id}/owner`)).checklist.stages[1].tests.find((t) => t.key === 'belowValue')
      return { ...test, value: Math.round(test.value * 1000) / 1000 }
    }
    assert.equal((await ok('GET', '/api/profile')).profile.marginWanted, 0.25)
    await ok('PATCH', `/api/assets/${rows[0].asset.id}`, { valueEstimate: 20 / 0.9 })
    assert.deepEqual(await below(), { key: 'belowValue', passed: false, value: 0.1, wanted: 0.25 })
    assert.equal((await ok('PATCH', '/api/profile', { marginWanted: 0.05 })).profile.marginWanted, 0.05)
    assert.deepEqual(await below(), { key: 'belowValue', passed: true, value: 0.1, wanted: 0.05 })
    const watched = (await ok('GET', '/api/portfolio/watchlist')).rows[0].checklist.stages[1].tests.find((t) => t.key === 'belowValue')
    assert.equal(watched.wanted, 0.05)
    for (const wrong of [0.95, -0.1, '25', null]) assert.equal((await api('PATCH', '/api/profile', { marginWanted: wrong })).status, 400)
  })
})
