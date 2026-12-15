import { test } from 'node:test'
import assert from 'node:assert/strict'

import { checklist } from '../src/server/portfolio/checklist.js'
import { businessYears } from '../src/server/portfolio/owner.js'
import { fakeProviders, withApp } from './helpers/app.js'

const results = (list) => Object.fromEntries(list.tests.map((test) => [test.key, test.passed]))

test('a strong business passes all eight tests', () => {
  const years = businessYears([
    { periodEnd: '2025-12-31', figures: { revenue: 1200, netIncome: 240, equity: 1000, totalAssets: 2000, longTermDebt: 300, stockIssuedOrBought: -50 } },
    { periodEnd: '2024-12-31', figures: { revenue: 1100, netIncome: 200, equity: 1000, totalAssets: 1900, stockIssuedOrBought: -20 } },
    { periodEnd: '2023-12-31', figures: { revenue: 1000, netIncome: 180, equity: 1000 } }
  ])
  const list = checklist(years, { earningsYield: 0.06, ownerEarningsYield: 0.05 }, 0.042)
  assert.equal(list.passed, 8)
  assert.deepEqual(list.tests.map((t) => t.key), ['earningsYield', 'ownerEarningsYield', 'lowDebt', 'returnOnEquity', 'returnOnAssets', 'profitable', 'revenueGrowing', 'buyback'])
})

test('one-time items, negative equity and missing figures are judged as the tests say', () => {
  // Transat-like: a one-time gain makes 2025 look profitable; equity below zero.
  const owing = businessYears([
    { periodEnd: '2025-10-31', figures: { revenue: 3400, netIncome: 242, normalizedIncome: -96, equity: -645, longTermDebt: 200, stockIssuedOrBought: 2 } },
    { periodEnd: '2024-10-31', figures: { revenue: 3300, netIncome: -114, normalizedIncome: -120, equity: -889 } }
  ])
  assert.deepEqual(results(checklist(owing, { earningsYield: -1.4, ownerEarningsYield: 0.86 }, 0.042)),
    { earningsYield: false, ownerEarningsYield: true, lowDebt: false, returnOnEquity: false, returnOnAssets: null, profitable: false, revenueGrowing: true, buyback: false })
  // No bond yield: the first two are unknown and do not count.
  const unknown = checklist(owing, { earningsYield: 0.1, ownerEarningsYield: 0.1 }, null)
  assert.equal(unknown.tests[0].passed, null)
  assert.equal(unknown.tests[1].passed, null)
  // Current figures only (TMX): today's debt and return on equity, the rest unknown.
  assert.deepEqual(results(checklist([], { earningsYield: 0.05, ownerEarningsYield: null, debtToEquity: 0.5, returnOnEquity: 0.2 }, 0.042)),
    { earningsYield: true, ownerEarningsYield: null, lowDebt: true, returnOnEquity: true, returnOnAssets: null, profitable: null, revenueGrowing: null, buyback: null })
  // One year is not enough to say a business is profitable or growing.
  const single = checklist(businessYears([{ periodEnd: '2025-12-31', figures: { revenue: 10, netIncome: 1, equity: 5 } }]), {}, 0.04)
  assert.equal(results(single).profitable, null)
  assert.equal(results(single).revenueGrowing, null)
})

test('return on assets fails a high return on a thin layer of equity, and skips banks and insurers', () => {
  // Lenovo-like: 25% on equity, 3% on assets.
  const thin = businessYears([
    { periodEnd: '2026-03-31', figures: { revenue: 6900, netIncome: 160, equity: 640, totalAssets: 4850, longTermDebt: 300 } },
    { periodEnd: '2025-03-31', figures: { revenue: 6100, netIncome: 130, equity: 570, totalAssets: 4200, longTermDebt: 400 } }
  ])
  assert.equal(thin[0].returnOnAssets, 160 / 4850)
  assert.deepEqual([results(checklist(thin, {}, 0.04)).returnOnEquity, results(checklist(thin, {}, 0.04)).returnOnAssets], [true, false])
  // The average decides: 6% and 8.2% make 7.1%.
  const edge = businessYears([
    { periodEnd: '2025-12-31', figures: { netIncome: 82, totalAssets: 1000 } },
    { periodEnd: '2024-12-31', figures: { netIncome: 60, totalAssets: 1000 } }
  ])
  assert.equal(results(checklist(edge, {}, 0.04)).returnOnAssets, true)
  // One year, or no total assets, is unknown.
  assert.equal(results(checklist(edge.slice(0, 1), {}, 0.04)).returnOnAssets, null)
  assert.equal(results(checklist(businessYears([{ periodEnd: '2025-12-31', figures: { netIncome: 1, equity: 5 } }, { periodEnd: '2024-12-31', figures: { netIncome: 1, equity: 5 } }]), {}, 0.04)).returnOnAssets, null)
  // An insurer: debt and assets say nothing of it; the rest still counts.
  const insurer = businessYears([
    { periodEnd: '2025-12-31', figures: { revenue: 400, netIncome: 64, equity: 400, totalAssets: 10000, longTermDebt: 800 } },
    { periodEnd: '2024-12-31', figures: { revenue: 380, netIncome: 58, equity: 390, totalAssets: 9500, longTermDebt: 800 } }
  ])
  const judged = results(checklist(insurer, {}, 0.04, 'Financials'))
  assert.deepEqual([judged.lowDebt, judged.returnOnAssets, judged.returnOnEquity, judged.profitable], [null, null, true, true])
  assert.deepEqual([results(checklist(insurer, {}, 0.04)).lowDebt, results(checklist(insurer, {}, 0.04)).returnOnAssets], [false, false])
})

test('each test gives the figure it used, or why it is unknown', () => {
  const years = businessYears([
    { periodEnd: '2025-12-31', figures: { revenue: 1200, netIncome: 240, equity: 1000, totalAssets: 2000, longTermDebt: 300, stockIssuedOrBought: -50 } },
    { periodEnd: '2024-12-31', figures: { revenue: 1100, netIncome: -20, equity: 1000, totalAssets: 1900, stockIssuedOrBought: 20 } },
    { periodEnd: '2023-12-31', figures: { revenue: 1000, netIncome: 180, equity: 1000 } }
  ])
  const byKey = (list) => Object.fromEntries(list.tests.map(({ key, ...rest }) => [key, rest]))
  const tests = byKey(checklist(years, { earningsYield: 0.06, ownerEarningsYield: null }, 0.042))
  assert.deepEqual(tests.earningsYield, { passed: true, value: 0.06, against: 0.042 })
  assert.deepEqual(tests.ownerEarningsYield, { passed: null, value: null, against: 0.042, reason: 'figures' })
  assert.deepEqual(tests.lowDebt, { passed: true, value: 0.3 })
  assert.equal(tests.returnOnEquity.years, 3)
  assert.equal(tests.returnOnAssets.years, 2)
  assert.deepEqual(tests.profitable, { passed: false, value: 2, years: 3 })
  assert.deepEqual([tests.revenueGrowing.passed, Math.round(tests.revenueGrowing.value * 100), tests.revenueGrowing.since], [true, 20, '2023'])
  assert.deepEqual(tests.buyback, { passed: true, value: 30, years: 2 })
  // No bond yield; a bank; equity below zero.
  assert.equal(byKey(checklist(years, { earningsYield: 0.06 }, null)).earningsYield.reason, 'bond')
  const bank = byKey(checklist(years, {}, 0.042, 'Financials'))
  assert.deepEqual([bank.lowDebt, bank.returnOnAssets], [{ passed: null, reason: 'financial' }, { passed: null, reason: 'financial' }])
  const owing = byKey(checklist(businessYears([{ periodEnd: '2025-12-31', figures: { netIncome: 1, equity: -5 } }]), {}, 0.042))
  assert.deepEqual([owing.lowDebt, owing.returnOnEquity], [{ passed: false, value: null, owing: true }, { passed: false, value: null, owing: true }])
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
    // MFC earns 25% for its price but passes 1 test; AAPL earns 1.5% and passes 5.
    assert.deepEqual(rows.map((row) => [row.asset.symbol, row.checklist?.passed ?? null]), [['AAPL', 5], ['MFC.TO', 1], ['VWCE.DE', null]])
    const view = await ok('GET', `/api/portfolio/assets/${rows[0].asset.id}/owner`)
    assert.equal(view.checklist.passed, 5)
    assert.deepEqual(view.bondYield, { date: '2026-12-07', value: 0.042 })
  })
})
