import assert from 'node:assert/strict'
import test from 'node:test'

import { periodOf } from '../src/server/portfolio/periods.js'
import { fakeProviders, withApp } from './helpers/app.js'

const close = (actual, expected, digits = 6) => assert.ok(Math.abs(actual - expected) < 10 ** -digits, `${actual} is not ${expected}`)

const providers = () => fakeProviders({
  closes: { 'VWCE.DE': [{ date: '2026-12-08', close: 166 }], AAPL: [{ date: '2026-12-08', close: 220 }] },
  rates: [{ currency: 'USD', date: '2025-01-02', perEur: 1.25 }, { currency: 'USD', date: '2026-12-08', perEur: 1.1 }]
})

async function seed(ok) {
  const broker = (await ok('POST', '/api/accounts', { name: 'Broker', currency: 'EUR' })).account
  const fifo = (await ok('POST', '/api/accounts', { name: 'Fifo', currency: 'EUR', costMethod: 'fifo' })).account
  const vwce = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'VWCE.DE' })).asset
  const aapl = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'AAPL' })).asset
  const add = (body) => ok('POST', '/api/transactions', body)
  for (const account of [broker, fifo]) {
    await add({ accountId: account.id, assetId: vwce.id, type: 'buy', date: '2025-03-10', quantity: 10, price: 100, fee: 2 })
    await add({ accountId: account.id, assetId: vwce.id, type: 'buy', date: '2025-08-10', quantity: 10, price: 140, fee: 2 })
    await add({ accountId: account.id, assetId: vwce.id, type: 'sell', date: '2026-02-10', quantity: 10, price: 150, fee: 2 })
  }
  await add({ accountId: broker.id, assetId: aapl.id, type: 'buy', date: '2025-01-02', quantity: 5, price: 200, fee: 1 })
  await add({ accountId: broker.id, assetId: aapl.id, type: 'dividend', date: '2025-11-03', amount: 5, fee: 0.75 })
  await add({ accountId: broker.id, assetId: aapl.id, type: 'sell', date: '2026-05-04', quantity: 2, price: 230, fee: 1 })
  await add({ accountId: broker.id, assetId: vwce.id, type: 'fee', date: '2026-06-30', amount: 1.5 })
  await add({ accountId: broker.id, type: 'fee', date: '2026-03-31', amount: 3 })
  await add({ accountId: broker.id, type: 'interest', date: '2026-04-01', amount: 4, fee: 1 })
  await add({ accountId: broker.id, type: 'deposit', date: '2025-01-01', amount: 5000 })
  await ok('POST', '/api/market-data/refresh')
  return { broker, fifo, vwce, aapl }
}

test('periods are years, quarters or months', () => {
  assert.equal(periodOf('2026-05-04', 'year'), '2026')
  assert.equal(periodOf('2026-05-04', 'quarter'), '2026-Q2')
  assert.equal(periodOf('2026-12-31', 'quarter'), '2026-Q4')
  assert.equal(periodOf('2026-05-04', 'month'), '2026-05')
})

test('the periods add up to the summary, for the whole and each account', () => withApp({ providers: providers() }, async ({ ok }) => {
  const { broker, fifo } = await seed(ok)
  for (const account of [null, broker.id, fifo.id]) {
    for (const group of ['year', 'quarter', 'month']) {
      const suffix = account ? `&account=${account}` : ''
      const [{ summary }, result] = await Promise.all([ok('GET', `/api/portfolio/summary?${suffix}`), ok('GET', `/api/portfolio/periods?group=${group}${suffix}`)])
      const { totals } = result
      close(totals.realized, summary.realizedBase)
      close(totals.dividends, summary.dividendsBase)
      close(totals.withheld, summary.withheldBase)
      close(totals.income, summary.incomeBase)
      close(totals.fees + totals.withheld, summary.feesBase)
      close(result.periods.reduce((sum, period) => sum + period.realized, 0), totals.realized)
    }
  }
}))

test('each method gives its own realized result, by year with assets', () => withApp({ providers: providers() }, async ({ ok }) => {
  const { broker, fifo, vwce, aapl } = await seed(ok)
  const average = await ok('GET', `/api/portfolio/periods?group=year&account=${broker.id}`)
  assert.deepEqual(average.periods.map((period) => period.period), ['2026', '2025'])
  const [y2026, y2025] = average.periods
  // Average cost 2404 / 20 = 120.2 a unit: 10 sold at 150 less 2 = 1498 - 1202.
  const etf = y2026.assets.find((entry) => entry.asset.id === vwce.id)
  close(etf.realized, 296 - 1.5)
  // 2 of 5 AAPL that cost 1001 dollars, sold for 459, both at 1.25 a euro.
  const apple = y2026.assets.find((entry) => entry.asset.id === aapl.id)
  close(apple.realized, 459 / 1.25 - (1001 / 1.25) * 0.4)
  close(y2026.realized, etf.realized + apple.realized - 3)
  close(y2026.accountFees, 3 + 1.5)
  close(y2026.tradingFees, 1 / 1.25 + 2)
  close(y2026.income, 3)
  close(y2025.withheld, 0.75 / 1.25)
  close(y2025.dividendsGross, 5 / 1.25)
  close(y2025.dividends, 4.25 / 1.25)
  close(y2025.tradingFees, 4 + 1 / 1.25)
  // FIFO sells the ten bought at 100: 1498 - 1002.
  const first = await ok('GET', `/api/portfolio/periods?group=quarter&account=${fifo.id}`)
  assert.deepEqual(first.periods.map((period) => period.period), ['2026-Q1', '2025-Q3', '2025-Q1'])
  close(first.periods[0].realized, 496)
}))

test('a custom range counts only its events but keeps the cost from before', () => withApp({ providers: providers() }, async ({ ok, api }) => {
  const { broker } = await seed(ok)
  const result = await ok('GET', `/api/portfolio/periods?group=month&from=2026-02-01&to=2026-02-28&account=${broker.id}`)
  assert.deepEqual(result.periods.map((period) => period.period), ['2026-02'])
  close(result.totals.realized, 296)
  assert.equal((await api('GET', '/api/portfolio/periods?group=week')).status, 400)
  assert.equal((await api('GET', '/api/portfolio/periods?from=2026-13-01')).status, 400)
  assert.equal((await api('GET', '/api/portfolio/periods?from=2026-03-01&to=2026-02-01')).status, 400)
}))
