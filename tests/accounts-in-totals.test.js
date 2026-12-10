import assert from 'node:assert/strict'
import test from 'node:test'

import { accountsView } from '../src/server/adviser/views.js'
import { fakeProviders, withApp } from './helpers/app.js'

const close = (actual, expected, digits = 6) => assert.ok(Math.abs(actual - expected) < 10 ** -digits, `${actual} is not ${expected}`)

const providers = () => fakeProviders({
  closes: {
    'VWCE.DE': [{ date: '2026-12-07', close: 160 }, { date: '2026-12-08', close: 166 }],
    bitcoin: [{ date: '2026-12-08', close: 90000 }]
  }
})

async function seed(ok) {
  const broker = (await ok('POST', '/api/accounts', { name: 'Broker', currency: 'EUR' })).account
  const exchange = (await ok('POST', '/api/accounts', { name: 'Exchange', kind: 'exchange', currency: 'EUR' })).account
  const vwce = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'VWCE.DE' })).asset
  const btc = (await ok('POST', '/api/assets', { provider: 'coingecko', providerId: 'bitcoin', currency: 'EUR' })).asset
  const add = (body) => ok('POST', '/api/transactions', body)
  await add({ accountId: broker.id, type: 'deposit', date: '2026-01-01', amount: 2000 })
  await add({ accountId: broker.id, assetId: vwce.id, type: 'buy', date: '2026-01-15', quantity: 10, price: 130 })
  await add({ accountId: exchange.id, assetId: vwce.id, type: 'buy', date: '2026-02-01', quantity: 5, price: 140 })
  await add({ accountId: exchange.id, assetId: btc.id, type: 'buy', date: '2026-02-01', quantity: 0.1, price: 80000 })
  await ok('POST', '/api/market-data/refresh')
  return { broker, exchange, vwce, btc }
}

test('an account counts in the totals until it is left out', () => withApp({ providers: providers() }, async ({ ok }) => {
  const { exchange } = await seed(ok)
  assert.equal(exchange.inTotals, true)
  const before = (await ok('GET', '/api/portfolio/summary')).summary.valueBase
  close(before, 15 * 166 + 9000)
  assert.equal((await ok('PATCH', `/api/accounts/${exchange.id}`, { inTotals: false })).account.inTotals, false)
  close((await ok('GET', '/api/portfolio/summary')).summary.valueBase, 10 * 166)
}))

test('a left-out account drops out of every whole-portfolio figure', () => withApp({ providers: providers() }, async ({ ok }) => {
  const { exchange, vwce, btc } = await seed(ok)
  await ok('PATCH', `/api/accounts/${exchange.id}`, { inTotals: false })

  const { holdings } = await ok('GET', '/api/portfolio/holdings')
  assert.deepEqual(holdings.map((holding) => holding.asset.id), [vwce.id])
  close(holdings[0].quantity, 10)
  close(holdings[0].weight, 1)

  const history = await ok('GET', '/api/portfolio/history?range=max')
  close(history.points.at(-1).value, 10 * 166)
  // Only the counted account's money: its buys, the exchange's 8,700 left out.
  close(history.points.at(-1).netDeposits, 10 * 130)
  await ok('GET', '/api/portfolio/periods?group=year')
  const years = await ok('GET', '/api/portfolio/years')
  assert.ok(years.years.length > 0)
  const look = await ok('GET', '/api/portfolio/look-through')
  assert.ok([...look.holdings, ...look.uncounted].every((entry) => entry.assetId !== btc.id))
  await ok('GET', '/api/income/summary')
}))

test('a left-out account leaves Activity and the asset pages, and is still seen alone', () => withApp({ providers: providers() }, async ({ ok }) => {
  const { broker, exchange, vwce, btc } = await seed(ok)
  await ok('PATCH', `/api/accounts/${exchange.id}`, { inTotals: false })

  close((await ok('GET', `/api/portfolio/summary?account=${exchange.id}`)).summary.valueBase, 5 * 166 + 9000)
  const position = await ok('GET', `/api/portfolio/assets/${vwce.id}`)
  close(position.holding.quantity, 10)
  assert.deepEqual(position.accounts.map((entry) => entry.account.id), [broker.id])
  const coin = await ok('GET', `/api/portfolio/assets/${btc.id}`)
  assert.equal(coin.holding, null)
  // The page names where its transactions are instead of offering to delete it.
  assert.deepEqual(coin.leftOut, [{ id: exchange.id, name: 'Exchange' }])
  assert.deepEqual(position.leftOut, [{ id: exchange.id, name: 'Exchange' }])

  // Activity for all accounts, and for one asset, leaves it out; alone it is all there.
  const all = (await ok('GET', '/api/transactions')).transactions
  assert.ok(all.length > 0 && all.every((t) => t.accountId === broker.id))
  assert.equal((await ok('GET', `/api/transactions?asset=${btc.id}`)).transactions.length, 0)
  assert.equal((await ok('GET', `/api/transactions?account=${exchange.id}`)).transactions.length, 2)

  const { accounts } = await ok('GET', '/api/portfolio/accounts')
  const byId = new Map(accounts.map((account) => [account.id, account]))
  assert.equal(byId.get(exchange.id).share, null)
  close(byId.get(exchange.id).valueBase, 5 * 166 + 9000)
  close(byId.get(broker.id).share, 1)
}))

test('the last account counted cannot be left out', () => withApp({ providers: providers() }, async ({ ok, api }) => {
  const { broker, exchange } = await seed(ok)
  await ok('PATCH', `/api/accounts/${exchange.id}`, { inTotals: false })
  assert.equal((await api('PATCH', `/api/accounts/${broker.id}`, { inTotals: false })).status, 409)
  // Editing anything else on a left-out account keeps it left out.
  assert.equal((await ok('PATCH', `/api/accounts/${exchange.id}`, { notes: 'cold storage' })).account.inTotals, false)
}))

test('the Adviser lists only the accounts in the whole portfolio', () => {
  const account = (name, inTotals) => ({ name, kind: 'broker', currency: 'EUR', costMethod: 'average', archived: false, inTotals, share: inTotals ? 1 : null, holdings: 1 })
  assert.deepEqual(accountsView({ accounts: [account('Broker', true), account('Exchange', false)] }, { amounts: false }).map((row) => row.name), ['Broker'])
})

test('the income calendar does not show what a left-out account holds as watched', () => withApp({ providers: fakeProviders({
  closes: { 'VWCE.DE': [{ date: '2026-12-08', close: 166 }], 'VFV.TO': [{ date: '2026-12-08', close: 40 }] },
  events: { 'VFV.TO': { dividends: [{ exDate: '2026-12-20', payDate: '2026-12-29', amount: 0.1, currency: 'CAD' }], earnings: [] } }
}) }, async ({ ok }) => {
  const broker = (await ok('POST', '/api/accounts', { name: 'Broker', currency: 'EUR' })).account
  const exchange = (await ok('POST', '/api/accounts', { name: 'Exchange', currency: 'EUR' })).account
  const vwce = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'VWCE.DE' })).asset
  const vfv = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'VFV.TO' })).asset
  await ok('POST', '/api/transactions', { accountId: broker.id, assetId: vwce.id, type: 'buy', date: '2026-01-15', quantity: 1, price: 130 })
  await ok('POST', '/api/transactions', { accountId: exchange.id, assetId: vfv.id, type: 'buy', date: '2026-01-15', quantity: 10, price: 35 })
  await ok('PATCH', `/api/assets/${vfv.id}`, { watched: true })
  await ok('POST', '/api/market-data/refresh')
  const dates = async () => (await ok('GET', '/api/income/calendar')).entries.filter((entry) => entry.assetId === vfv.id)
  assert.ok((await dates()).length > 0, 'held and counted: its dates show')
  await ok('PATCH', `/api/accounts/${exchange.id}`, { inTotals: false })
  assert.deepEqual(await dates(), [])
}))
