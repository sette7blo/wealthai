import assert from 'node:assert/strict'
import test from 'node:test'

import { withApp } from './helpers/app.js'

async function setup(ok) {
  const account = (await ok('POST', '/api/accounts', { name: 'Broker', currency: 'EUR' })).account
  const asset = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'AAPL' })).asset
  return { account, asset }
}

test('each type asks for what it needs', () => withApp(async ({ ok, api }) => {
  const { account, asset } = await setup(ok)
  const post = (body) => api('POST', '/api/transactions', { accountId: account.id, date: '2026-01-02', ...body })
  assert.equal((await post({ type: 'buy', quantity: 1 })).status, 400)
  assert.equal((await post({ type: 'buy', assetId: asset.id, quantity: 0, price: 1 })).status, 400)
  assert.match((await post({ type: 'buy', quantity: 1, price: 1 })).json.error, /needs an asset/)
  assert.match((await post({ type: 'buy', assetId: asset.id, quantity: 1, price: 1, currency: 'EUR' })).json.error, /Trades of AAPL are in USD/)
  assert.match((await post({ type: 'deposit', assetId: asset.id, amount: 1 })).json.error, /has no asset/)
  assert.match((await post({ type: 'dividend', assetId: asset.id, amount: 1, fee: 2 })).json.error, /withheld/)
  assert.equal((await post({ type: 'buy', assetId: asset.id, quantity: 1, price: 1, date: '2026-12-09' })).status, 400)
  assert.equal((await post({ type: 'buy', assetId: asset.id, quantity: 1, price: 1, date: '2026-02-30' })).status, 400)
  assert.equal((await post({ type: 'swap', assetId: asset.id })).status, 400)

  const buy = (await post({ type: 'buy', assetId: asset.id, quantity: '2', price: '100.5', fee: 1 })).json.transaction
  assert.deepEqual({ quantity: buy.quantity, price: buy.price, currency: buy.currency, amount: buy.amount }, { quantity: 2, price: 100.5, currency: 'USD', amount: 0 })
  const dividend = (await post({ type: 'dividend', assetId: asset.id, amount: 1.2, fee: 0.2 })).json.transaction
  assert.equal(dividend.currency, 'USD')
  const interest = (await post({ type: 'interest', amount: 3 })).json.transaction
  assert.equal(interest.currency, 'EUR')
}))

test('no change may sell more than the account held', () => withApp(async ({ ok, api }) => {
  const { account, asset } = await setup(ok)
  const base = { accountId: account.id, assetId: asset.id, price: 100 }
  const buy = (await ok('POST', '/api/transactions', { ...base, type: 'buy', date: '2026-01-02', quantity: 2 })).transaction
  const sell = (await ok('POST', '/api/transactions', { ...base, type: 'sell', date: '2026-02-01', quantity: 2 })).transaction
  assert.match((await api('POST', '/api/transactions', { ...base, type: 'sell', date: '2026-03-01', quantity: 1 })).json.error, /more AAPL than Broker held \(0\)/)
  // Moving the sale before the buy, shrinking the buy or deleting it would all break the history.
  assert.equal((await api('PATCH', `/api/transactions/${sell.id}`, { date: '2026-01-01' })).status, 400)
  assert.equal((await api('PATCH', `/api/transactions/${buy.id}`, { quantity: 1 })).status, 400)
  assert.equal((await api('DELETE', `/api/transactions/${buy.id}`)).status, 400)
  assert.equal((await api('DELETE', `/api/transactions/${sell.id}`)).status, 204)
  assert.equal((await api('DELETE', `/api/transactions/${buy.id}`)).status, 204)
}))

test('moving a trade to another account checks both accounts', () => withApp(async ({ ok, api }) => {
  const { account, asset } = await setup(ok)
  const other = (await ok('POST', '/api/accounts', { name: 'Other', currency: 'EUR' })).account
  const base = { accountId: account.id, assetId: asset.id, price: 100 }
  const buy = (await ok('POST', '/api/transactions', { ...base, type: 'buy', date: '2026-01-02', quantity: 2 })).transaction
  await ok('POST', '/api/transactions', { ...base, type: 'sell', date: '2026-02-01', quantity: 1 })
  assert.equal((await api('PATCH', `/api/transactions/${buy.id}`, { accountId: other.id })).status, 400)
}))

test('lists come newest first and can be filtered', () => withApp(async ({ ok }) => {
  const { account, asset } = await setup(ok)
  await ok('POST', '/api/transactions', { accountId: account.id, type: 'deposit', date: '2026-01-01', amount: 500 })
  await ok('POST', '/api/transactions', { accountId: account.id, assetId: asset.id, type: 'buy', date: '2026-01-02', quantity: 1, price: 100 })
  const all = (await ok('GET', '/api/transactions')).transactions
  assert.deepEqual(all.map((t) => t.type), ['buy', 'deposit'])
  assert.deepEqual((await ok('GET', `/api/transactions?asset=${asset.id}`)).transactions.map((t) => t.type), ['buy'])
  assert.deepEqual((await ok('GET', '/api/transactions?type=deposit')).transactions.map((t) => t.amount), [500])
  assert.deepEqual((await ok('GET', '/api/transactions?account=999')).transactions, [])
}))

test('editing a trade to another asset takes that asset\'s currency; cash keeps its own', () => withApp(async ({ ok }) => {
  const { account, asset } = await setup(ok)
  const etf = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'VWCE.DE' })).asset
  const buy = (await ok('POST', '/api/transactions', { accountId: account.id, assetId: asset.id, type: 'buy', date: '2026-01-02', quantity: 1, price: 100 })).transaction
  assert.equal((await ok('PATCH', `/api/transactions/${buy.id}`, { assetId: etf.id })).transaction.currency, 'EUR')
  const interest = (await ok('POST', '/api/transactions', { accountId: account.id, type: 'interest', date: '2026-01-02', amount: 3, currency: 'USD' })).transaction
  assert.equal((await ok('PATCH', `/api/transactions/${interest.id}`, { note: 'cash' })).transaction.currency, 'USD')
}))
