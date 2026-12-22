import assert from 'node:assert/strict'
import test from 'node:test'

import { fundCheck } from '../src/server/portfolio/fund-check.js'
import { fakeProviders, withApp } from './helpers/app.js'

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} is not ${expected}`)
const closes = (first, last) => [['2024-01-02', first], ['2024-07-01', last], ['2026-01-01', last]]
const span = 730 / 365
const benchmark = { closes: [['2023-12-29', 50], ['2026-01-01', 60.5]], dividends: [], rate: () => 2 }

test('a fund that pays out of its price is caught, and measured against the benchmark', () => {
  // 100 to 80 while paying 40: half of what it paid was taken back.
  const check = fundCheck({ closes: closes(100, 80), dividends: [{ exDate: '2024-01-02', amount: 9 }, { exDate: '2024-07-01', amount: 20 }, { exDate: '2025-06-30', amount: 20 }], benchmark, mer: 1.5 })
  assert.deepEqual([check.from, check.to, check.mer, check.payoutRate], ['2024-01-02', '2026-01-01', 1.5, 0.25])
  assert.deepEqual(check.payout, { passed: false, paid: 0.4, priceChange: 80 / 100 - 1, undone: 0.5 })
  // 0.8 with 20 on 80 reinvested twice; the benchmark made 21% in two years.
  near(check.against.value, (0.8 * 1.25 * 1.25) ** (1 / span) - 1)
  near(check.against.benchmark, 0.1)
  assert.equal(check.against.passed, true)
})

test('what cannot be judged says why', () => {
  const reasons = (over) => { const c = fundCheck({ closes: closes(100, 110), benchmark, ...over }); return [c.payout.reason, c.against.reason] }
  assert.deepEqual(reasons({ closes: [['2025-06-01', 10], ['2026-01-01', 9]] }), ['short', 'short'])
  assert.deepEqual(reasons({ closes: [] }), ['short', 'short'])
  assert.deepEqual(reasons({ benchmark: null }), ['none', 'none'])
  assert.deepEqual(reasons({ benchmark: 'self' }), ['none', 'self'])
  assert.deepEqual(reasons({ benchmark: { ...benchmark, closes: [['2025-01-01', 50], ['2026-01-01', 60]] } }), ['none', 'start'])
  // A price that rose keeps all it paid; five years at most.
  const risen = fundCheck({ closes: [['2015-01-02', 500], ['2021-01-01', 100], ['2026-01-01', 110]], dividends: [{ exDate: '2016-01-01', amount: 300 }, { exDate: '2022-01-01', amount: 5 }] })
  assert.equal(risen.from, '2021-01-01')
  assert.deepEqual([risen.payout.passed, risen.payout.paid, risen.payout.undone], [true, 0.05, 0])
})

test('the API gives funds their check and tells their payouts from company dividends', () => {
  const providers = fakeProviders({
    closes: { 'HHIS.TO': [{ date: '2025-06-02', close: 20 }, { date: '2026-12-08', close: 15 }], 'MFC.TO': [{ date: '2025-06-02', close: 40 }, { date: '2026-12-08', close: 50 }] },
    dividends: { 'HHIS.TO': ['2026-08-31', '2026-09-30', '2026-10-30', '2026-11-30'].map((exDate) => ({ exDate, amount: 0.25, currency: 'CAD' })), 'MFC.TO': ['2026-02-20', '2026-05-20', '2026-08-20', '2026-11-20'].map((exDate) => ({ exDate, amount: 0.5, currency: 'CAD' })) }
  })
  return withApp({ providers }, async ({ ok }) => {
    await ok('PATCH', '/api/profile', { baseCurrency: 'CAD' })
    const { account } = await ok('POST', '/api/accounts', { name: 'Broker', currency: 'CAD' })
    const add = async (providerId) => (await ok('POST', '/api/assets', { provider: 'yahoo', providerId })).asset
    const [fund, stock] = [await add('HHIS.TO'), await add('MFC.TO')]
    for (const [asset, price] of [[fund, 20], [stock, 40]]) await ok('POST', '/api/transactions', { accountId: account.id, assetId: asset.id, type: 'buy', date: '2025-06-02', quantity: 10, price })
    await ok('POST', '/api/transactions', { accountId: account.id, assetId: fund.id, type: 'dividend', date: '2026-11-30', amount: 2.5 })
    await ok('POST', '/api/transactions', { accountId: account.id, assetId: stock.id, type: 'dividend', date: '2026-11-20', amount: 5, fee: 1 })
    await ok('POST', '/api/market-data/refresh', {})
    await ok('PATCH', '/api/profile', { benchmarkAssetId: stock.id })

    const { fundCheck: check, checklist } = await ok('GET', `/api/portfolio/assets/${fund.id}/owner`)
    assert.equal(checklist, null)
    near(check.payout.undone, 5)
    assert.deepEqual([check.payout.passed, check.against.passed, check.benchmark.symbol, check.mer], [false, false, 'MFC.TO', null])
    assert.equal((await ok('GET', `/api/portfolio/assets/${stock.id}/owner`)).fundCheck, null)
    assert.equal((await ok('GET', `/api/portfolio/assets/${fund.id}/purchase`)).fundCheck.payout.passed, false)

    const income = await ok('GET', '/api/income/summary')
    assert.deepEqual([income.companies, income.funds], [{ forwardBase: 20, receivedBase: 4 }, { forwardBase: 30, receivedBase: 2.5 }])
    assert.deepEqual([income.forwardBase, income.receivedBase], [50, 6.5])
    assert.deepEqual(income.holdings.map((row) => [row.symbol, row.fund, row.payout?.passed ?? null]), [['HHIS.TO', true, false], ['MFC.TO', false, null]])
  })
})
