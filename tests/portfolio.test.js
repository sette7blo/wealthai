import assert from 'node:assert/strict'
import test from 'node:test'

import { fakeProviders, withApp } from './helpers/app.js'

const close = (actual, expected, digits = 6) => assert.ok(Math.abs(actual - expected) < 10 ** -digits, `${actual} is not ${expected}`)

const providers = () => fakeProviders({
  closes: {
    'VWCE.DE': [{ date: '2026-12-07', close: 160 }, { date: '2026-12-08', close: 166 }],
    AAPL: [{ date: '2026-12-08', close: 220 }],
    bitcoin: [{ date: '2026-12-08', close: 90000 }]
  },
  rates: [{ currency: 'USD', date: '2026-01-02', perEur: 1.25 }, { currency: 'USD', date: '2026-12-08', perEur: 1.1 }]
})

async function seed(ok) {
  const broker = (await ok('POST', '/api/accounts', { name: 'Broker', currency: 'EUR' })).account
  const exchange = (await ok('POST', '/api/accounts', { name: 'Exchange', kind: 'exchange', currency: 'EUR', costMethod: 'fifo' })).account
  const vwce = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'VWCE.DE' })).asset
  const aapl = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'AAPL' })).asset
  const btc = (await ok('POST', '/api/assets', { provider: 'coingecko', providerId: 'bitcoin', currency: 'EUR' })).asset
  const add = (body) => ok('POST', '/api/transactions', body)
  await add({ accountId: broker.id, assetId: vwce.id, type: 'buy', date: '2026-01-15', quantity: 10, price: 130, fee: 2 })
  await add({ accountId: broker.id, assetId: vwce.id, type: 'buy', date: '2026-06-15', quantity: 10, price: 150, fee: 2 })
  await add({ accountId: broker.id, assetId: vwce.id, type: 'sell', date: '2026-09-01', quantity: 5, price: 160, fee: 2 })
  await add({ accountId: exchange.id, assetId: vwce.id, type: 'transfer_in', date: '2026-03-01', quantity: 5, price: 140 })
  await add({ accountId: broker.id, assetId: aapl.id, type: 'buy', date: '2026-01-02', quantity: 5, price: 200 })
  await add({ accountId: broker.id, assetId: aapl.id, type: 'dividend', date: '2026-01-02', amount: 2.5, fee: 0.5 })
  await add({ accountId: exchange.id, assetId: btc.id, type: 'buy', date: '2026-02-01', quantity: 0.1, price: 80000, fee: 10 })
  await add({ accountId: broker.id, type: 'fee', date: '2026-03-31', amount: 3 })
  await add({ accountId: broker.id, type: 'deposit', date: '2026-01-01', amount: 5000 })
  await ok('POST', '/api/market-data/refresh')
  return { broker, exchange, vwce, aapl, btc }
}

test('holdings add accounts together and value them in the base currency', () => withApp({ providers: providers() }, async ({ ok }) => {
  const { vwce, aapl, broker, exchange } = await seed(ok)
  const { holdings, warnings } = await ok('GET', '/api/portfolio/holdings')
  assert.deepEqual(warnings, [])
  const byId = new Map(holdings.map((holding) => [holding.asset.id, holding]))

  const etf = byId.get(vwce.id)
  close(etf.quantity, 20)
  close(etf.cost, 2103 + 700)
  close(etf.averagePrice, 2803 / 20)
  close(etf.valueBase, 20 * 166)
  close(etf.dayChangeBase, 20 * 6)
  assert.deepEqual(etf.accounts.map((entry) => [entry.accountId, entry.quantity]).sort(), [[broker.id, 15], [exchange.id, 5]])

  // Bought at 1.25 dollars a euro, valued at 1.10.
  const apple = byId.get(aapl.id)
  close(apple.costBase, 1000 / 1.25)
  close(apple.valueBase, 1100 / 1.1)
  close(apple.unrealizedBase, 1000 - 800)
  close(apple.dividendsBase, 2 / 1.25)
  assert.equal(holdings[0].asset.symbol, 'BTC')
  close(holdings.reduce((sum, holding) => sum + holding.weight, 0), 1)
}))

test('the summary splits the result into its parts', () => withApp({ providers: providers() }, async ({ ok }) => {
  await seed(ok)
  const { summary, baseCurrency, allocation, asOf } = await ok('GET', '/api/portfolio/summary')
  assert.equal(baseCurrency, 'EUR')
  assert.equal(asOf, '2026-12-08')
  close(summary.valueBase, 3320 + 1000 + 9000)
  close(summary.costBase, 2803 + 800 + 8010)
  close(summary.realizedBase, 97 - 3)
  close(summary.dividendsBase, 1.6)
  close(summary.withheldBase, 0.4)
  close(summary.feesBase, 2 + 2 + 2 + 10 + 3 + 0.4)
  close(summary.depositsBase, 5000)
  close(summary.totalReturnBase, summary.unrealizedBase + 94 + 1.6)
  assert.deepEqual(allocation.kind.map((slice) => slice.key), ['crypto', 'etf', 'stock'])
  assert.deepEqual(allocation.currency.map((slice) => slice.key), ['EUR', 'USD'])
  close(allocation.account.reduce((sum, slice) => sum + slice.share, 0), 1)
}))

test('a changed base currency converts every total', () => withApp({ providers: providers() }, async ({ ok }) => {
  await seed(ok)
  await ok('PATCH', '/api/profile', { baseCurrency: 'usd' })
  const { summary, baseCurrency } = await ok('GET', '/api/portfolio/summary')
  assert.equal(baseCurrency, 'USD')
  close(summary.valueBase, (3320 + 9000) * 1.1 + 1100)
}))

test('one account can be looked at alone, and per-account figures add up', () => withApp({ providers: providers() }, async ({ ok }) => {
  const { exchange } = await seed(ok)
  const alone = await ok('GET', `/api/portfolio/summary?account=${exchange.id}`)
  close(alone.summary.valueBase, 5 * 166 + 9000)
  const { accounts } = await ok('GET', '/api/portfolio/accounts')
  const total = (await ok('GET', '/api/portfolio/summary')).summary.valueBase
  close(accounts.reduce((sum, account) => sum + account.valueBase, 0), total)
  assert.equal(accounts.find((account) => account.id === exchange.id).holdings, 2)
}))

test('an asset page shows the consolidated position and each account', () => withApp({ providers: providers() }, async ({ ok }) => {
  const { vwce } = await seed(ok)
  const position = await ok('GET', `/api/portfolio/assets/${vwce.id}`)
  close(position.holding.quantity, 20)
  assert.deepEqual(position.accounts.map((entry) => entry.account.name).sort(), ['Broker', 'Exchange'])
}))

test('a holding without a price or rate is flagged, not counted as zero', () => withApp({ providers: fakeProviders() }, async ({ ok }) => {
  const account = (await ok('POST', '/api/accounts', { name: 'Broker', currency: 'EUR' })).account
  const aapl = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'AAPL' })).asset
  await ok('POST', '/api/transactions', { accountId: account.id, assetId: aapl.id, type: 'buy', date: '2026-01-02', quantity: 1, price: 100 })
  const { holdings, warnings } = await ok('GET', '/api/portfolio/holdings')
  assert.deepEqual(warnings, ['No exchange rate for USD', 'No price for AAPL'])
  assert.equal(holdings[0].valueBase, null)
  assert.equal(holdings[0].costBase, null)
}))

test('sold-out positions are listed apart when asked', () => withApp({ providers: providers() }, async ({ ok }) => {
  const account = (await ok('POST', '/api/accounts', { name: 'Broker', currency: 'EUR' })).account
  const vwce = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'VWCE.DE' })).asset
  await ok('POST', '/api/transactions', { accountId: account.id, assetId: vwce.id, type: 'buy', date: '2026-01-02', quantity: 1, price: 100 })
  await ok('POST', '/api/transactions', { accountId: account.id, assetId: vwce.id, type: 'sell', date: '2026-01-03', quantity: 1, price: 120 })
  const result = await ok('GET', '/api/portfolio/holdings?closed=1')
  assert.equal(result.holdings.length, 0)
  close(result.closed[0].realizedBase, 20)
}))

test('an account is reported in its own currency, the whole in the base currency', () => withApp({
  providers: fakeProviders({
    closes: { AAPL: [{ date: '2026-12-08', close: 220 }] },
    rates: [
      { currency: 'USD', date: '2026-01-02', perEur: 1.25 }, { currency: 'USD', date: '2026-12-08', perEur: 1.1 },
      { currency: 'CAD', date: '2026-01-02', perEur: 1.5 }, { currency: 'CAD', date: '2026-12-08', perEur: 1.6 }
    ]
  })
}, async ({ ok }) => {
  await ok('PATCH', '/api/profile', { baseCurrency: 'CAD' })
  const main = (await ok('POST', '/api/accounts', { name: 'Main', currency: 'USD' })).account
  const aapl = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'AAPL' })).asset
  await ok('POST', '/api/transactions', { accountId: main.id, assetId: aapl.id, type: 'buy', date: '2026-01-02', quantity: 5, price: 200 })

  const alone = await ok('GET', `/api/portfolio/summary?account=${main.id}`)
  assert.equal(alone.currency, 'USD')
  assert.equal(alone.baseCurrency, 'CAD')
  close(alone.summary.valueBase, 1100)
  close(alone.summary.costBase, 1000)

  const whole = await ok('GET', '/api/portfolio/summary')
  assert.equal(whole.currency, 'CAD')
  close(whole.summary.valueBase, 1100 / 1.1 * 1.6)
  close(whole.summary.costBase, 1000 / 1.25 * 1.5)

  const [figures] = (await ok('GET', '/api/portfolio/accounts')).accounts
  close(figures.value, 1100)
  close(figures.unrealized, 100)
  close(figures.valueBase, 1600)
  close(figures.share, 1)
}))
