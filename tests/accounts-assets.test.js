import assert from 'node:assert/strict'
import test from 'node:test'

import { withApp } from './helpers/app.js'

test('accounts are checked, unique by name, and archived when they have history', () => withApp(async ({ ok, api }) => {
  const { account } = await ok('POST', '/api/accounts', { name: ' Broker ', currency: 'eur' })
  assert.deepEqual({ name: account.name, kind: account.kind, currency: account.currency, costMethod: account.costMethod, archived: account.archived }, { name: 'Broker', kind: 'broker', currency: 'EUR', costMethod: 'average', archived: false })
  assert.equal((await api('POST', '/api/accounts', { name: 'broker', currency: 'EUR' })).status, 409)
  assert.equal((await api('POST', '/api/accounts', { name: 'X', currency: 'euro' })).status, 400)
  assert.equal((await api('POST', '/api/accounts', { name: 'X', currency: 'EUR', costMethod: 'lifo' })).status, 400)
  assert.equal((await api('POST', '/api/accounts', { currency: 'EUR' })).status, 400)

  const renamed = await ok('PATCH', `/api/accounts/${account.id}`, { name: 'Main broker', costMethod: 'fifo' })
  assert.equal(renamed.account.name, 'Main broker')
  assert.equal(renamed.account.currency, 'EUR')

  await ok('POST', '/api/transactions', { accountId: account.id, type: 'deposit', date: '2026-01-01', amount: 100 })
  assert.equal((await api('DELETE', `/api/accounts/${account.id}`)).status, 409)
  assert.equal((await ok('PATCH', `/api/accounts/${account.id}`, { archived: true })).account.archived, true)
  const other = (await ok('POST', '/api/accounts', { name: 'Empty', currency: 'USD' })).account
  assert.equal((await api('DELETE', `/api/accounts/${other.id}`)).status, 204)
  assert.equal((await api('GET', `/api/accounts/${other.id}`)).status, 404)
}))

test('assets from a source take its details; duplicates name the asset that exists', () => withApp(async ({ ok, api }) => {
  const { asset } = await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'AAPL', country: 'United States', sector: 'Technology' })
  assert.deepEqual({ symbol: asset.symbol, name: asset.name, kind: asset.kind, currency: asset.currency, country: asset.country }, { symbol: 'AAPL', name: 'Apple Inc.', kind: 'stock', currency: 'USD', country: 'United States' })
  const again = await api('POST', '/api/assets', { provider: 'yahoo', providerId: 'AAPL' })
  assert.equal(again.status, 409)
  assert.equal(again.json.assetId, asset.id)
  assert.equal((await api('POST', '/api/assets', { provider: 'yahoo', providerId: 'NOPE' })).status, 502)
  const coin = (await ok('POST', '/api/assets', { provider: 'coingecko', providerId: 'bitcoin', currency: 'chf' })).asset
  assert.equal(coin.currency, 'CHF')
  assert.equal(coin.symbol, 'BTC')

  const edited = await ok('PATCH', `/api/assets/${asset.id}`, { sector: 'Hardware', isin: 'us0378331005' })
  assert.equal(edited.asset.sector, 'Hardware')
  assert.equal((await ok('PATCH', `/api/assets/${asset.id}`, { sector: 'finance' })).asset.sector, 'Financials')
  assert.equal(edited.asset.isin, 'US0378331005')
  assert.equal(edited.asset.currency, 'USD')
  assert.equal(edited.asset.mer, null)
  assert.equal((await ok('PATCH', `/api/assets/${asset.id}`, { mer: '0.09' })).asset.mer, 0.09)
  assert.equal((await ok('PATCH', `/api/assets/${asset.id}`, { name: 'Apple' })).asset.mer, 0.09)
  for (const mer of [-1, 11, 'cheap']) assert.equal((await api('PATCH', `/api/assets/${asset.id}`, { mer })).status, 400)
  assert.equal((await ok('PATCH', `/api/assets/${asset.id}`, { mer: null })).asset.mer, null)
}))

test('an asset with transactions cannot be deleted', () => withApp(async ({ ok, api }) => {
  const account = (await ok('POST', '/api/accounts', { name: 'Broker', currency: 'EUR' })).account
  const asset = (await ok('POST', '/api/assets', { provider: 'manual', symbol: 'gold', name: 'Gold bar', kind: 'commodity', currency: 'EUR' })).asset
  await ok('POST', '/api/transactions', { accountId: account.id, assetId: asset.id, type: 'buy', date: '2026-01-01', quantity: 1, price: 2000 })
  assert.equal((await api('DELETE', `/api/assets/${asset.id}`)).status, 409)
}))
