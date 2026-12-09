import assert from 'node:assert/strict'
import test from 'node:test'

import { cashBalances, cashEffect, externalFlow } from '../src/server/portfolio/cash.js'
import { fakeProviders, withApp } from './helpers/app.js'

const close = (actual, expected, digits = 6) => assert.ok(Math.abs(actual - expected) < 10 ** -digits, `${actual} is not ${expected}`)

test('each kind of transaction moves cash its own way', () => {
  const t = (type, fields) => ({ type, fee: 0, amount: 0, quantity: 0, price: 0, ...fields })
  assert.equal(cashEffect(t('deposit', { amount: 100, fee: 1 })), 99)
  assert.equal(cashEffect(t('withdrawal', { amount: 50, fee: 1 })), -50)
  assert.equal(cashEffect(t('buy', { quantity: 2, price: 10, fee: 1 })), -21)
  assert.equal(cashEffect(t('sell', { quantity: 2, price: 10, fee: 1 })), 19)
  assert.equal(cashEffect(t('dividend', { amount: 10, fee: 1.5 })), 8.5)
  assert.equal(cashEffect(t('interest', { amount: 4, fee: 1 })), 3)
  assert.equal(cashEffect(t('fee', { amount: 3 })), -3)
  assert.equal(cashEffect(t('transfer_in', { quantity: 1, price: 10, fee: 2 })), -2)
  assert.equal(cashEffect(t('split', { quantity: 2 })), -0)
  assert.deepEqual(externalFlow(t('deposit', { amount: 100, fee: 1 })), { inflow: 100, outflow: 0 })
  assert.deepEqual(externalFlow(t('withdrawal', { amount: 50 })), { inflow: 0, outflow: 50 })
  assert.deepEqual(externalFlow(t('buy', { quantity: 1, price: 1 })), { inflow: 0, outflow: 0 })
  const balances = cashBalances([
    { account_id: 1, currency: 'EUR', ...t('deposit', { amount: 100 }) },
    { account_id: 1, currency: 'USD', ...t('dividend', { amount: 5 }) },
    { account_id: 2, currency: 'EUR', ...t('deposit', { amount: 70 }) }
  ], (id) => id === 1)
  assert.deepEqual([...balances.get(1)], [['EUR', 100], ['USD', 5]])
  assert.equal(balances.has(2), false)
})

const providers = () => fakeProviders({
  closes: { 'VWCE.DE': [{ date: '2026-11-02', close: 130 }, { date: '2026-12-07', close: 160 }, { date: '2026-12-08', close: 166 }] },
  rates: [{ currency: 'USD', date: '2026-01-02', perEur: 1.25 }, { currency: 'USD', date: '2026-12-08', perEur: 1.1 }]
})

async function seed(ok, { trackCash = true } = {}) {
  const account = (await ok('POST', '/api/accounts', { name: 'Broker', currency: 'EUR', trackCash })).account
  const other = (await ok('POST', '/api/accounts', { name: 'Wallet', currency: 'EUR' })).account
  const vwce = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'VWCE.DE' })).asset
  const add = (body) => ok('POST', '/api/transactions', { accountId: account.id, ...body })
  await add({ type: 'deposit', date: '2026-11-01', amount: 5000 })
  await add({ assetId: vwce.id, type: 'buy', date: '2026-11-02', quantity: 10, price: 130, fee: 2 })
  await add({ assetId: vwce.id, type: 'sell', date: '2026-12-07', quantity: 5, price: 160, fee: 2 })
  await add({ type: 'fee', date: '2026-11-30', amount: 3 })
  await add({ type: 'interest', date: '2026-12-01', amount: 4, fee: 1 })
  await add({ type: 'withdrawal', date: '2026-12-08', amount: 500 })
  await ok('POST', '/api/transactions', { accountId: other.id, assetId: vwce.id, type: 'buy', date: '2026-11-02', quantity: 1, price: 130 })
  await ok('POST', '/api/market-data/refresh')
  return { account, other, vwce }
}

const CASH = 5000 - 1302 + 798 - 3 + 3 - 500

test('a tracking account holds its cash, counted in value, accounts and allocation', () => withApp({ providers: providers() }, async ({ ok }) => {
  const { account, other } = await seed(ok)
  assert.equal(account.trackCash, true)
  assert.equal(other.trackCash, false)
  const data = await ok('GET', '/api/portfolio/summary')
  assert.deepEqual(data.warnings, [])
  assert.deepEqual(data.cash.map((entry) => [entry.accountId, entry.currency]), [[account.id, 'EUR']])
  close(data.cash[0].amount, CASH)
  close(data.summary.cashBase, CASH)
  close(data.summary.valueBase, 6 * 166 + CASH)
  close(data.summary.unrealizedBase, 6 * 166 - (651 + 130))
  const kinds = new Map(data.allocation.kind.map((slice) => [slice.key, slice.valueBase]))
  close(kinds.get('cash'), CASH)
  assert.equal(data.allocation.country.find((slice) => slice.key === 'cash').label, 'Cash')

  const { accounts } = await ok('GET', '/api/portfolio/accounts')
  const broker = accounts.find((entry) => entry.id === account.id)
  close(broker.value, 5 * 166 + CASH)
  close(broker.cash, CASH)
  close(broker.unrealized, 5 * 166 - 651)
  close(broker.unrealizedBase, 5 * 166 - 651)
  close(accounts.reduce((sum, entry) => sum + entry.share, 0), 1)

  const holdings = await ok('GET', `/api/portfolio/holdings?account=${account.id}`)
  close(holdings.cash[0].valueBase, CASH)
}))

test('the history holds the cash, and deposits are the flows of a tracking account', () => withApp({ providers: providers() }, async ({ ok }) => {
  const { account } = await seed(ok)
  const [{ summary }, history] = await Promise.all([ok('GET', `/api/portfolio/summary?account=${account.id}`), ok('GET', `/api/portfolio/history?range=max&account=${account.id}`)])
  assert.equal(history.points[0].date, '2026-11-01')
  assert.equal(history.points[0].value, 5000)
  assert.equal(history.points.at(-1).value.toFixed(2), summary.valueBase.toFixed(2))
  close(history.points.at(-1).netDeposits, 4500)
  close(history.gain, summary.valueBase - 4500)
  // The whole account's return: about the gain on the 5000 put in.
  assert.ok(Math.abs(history.returns.timeWeighted - history.gain / 5000) < 0.005, String(history.returns.timeWeighted))
  const whole = await ok('GET', '/api/portfolio/history?range=max')
  const all = await ok('GET', '/api/portfolio/summary')
  assert.equal(whole.points.at(-1).value.toFixed(2), all.summary.valueBase.toFixed(2))
}))

test('cash below zero warns; turning tracking off brings back the old figures', () => withApp({ providers: providers() }, async ({ ok, api }) => {
  const account = (await ok('POST', '/api/accounts', { name: 'Broker', currency: 'EUR', trackCash: true })).account
  const vwce = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'VWCE.DE' })).asset
  await ok('POST', '/api/transactions', { accountId: account.id, assetId: vwce.id, type: 'buy', date: '2026-11-02', quantity: 1, price: 130 })
  await ok('POST', '/api/market-data/refresh')
  const tracked = await ok('GET', '/api/portfolio/summary')
  assert.deepEqual(tracked.warnings, ['Cash in Broker (EUR) is below zero; record a deposit'])
  close(tracked.summary.valueBase, 166 - 130)
  const updated = (await ok('PATCH', `/api/accounts/${account.id}`, { trackCash: false })).account
  assert.equal(updated.trackCash, false)
  const plain = await ok('GET', '/api/portfolio/summary')
  assert.deepEqual(plain.warnings, [])
  assert.deepEqual(plain.cash, [])
  close(plain.summary.valueBase, 166)
  assert.equal((await api('GET', `/api/accounts/${account.id}`)).json.account.trackCash, false)
}))
