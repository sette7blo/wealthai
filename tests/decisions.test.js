import assert from 'node:assert/strict'
import test from 'node:test'

import { purchaseEffect } from '../src/server/portfolio/purchase.js'
import { fakeProviders, withApp } from './helpers/app.js'

const effect = (over = {}) => purchaseEffect({ quantity: 10, priceBase: 10, heldBase: 100, totalBase: 1000, cashBase: 0, ...over })

test('a purchase comes out of tracked cash first, and the rest is new money', () => {
  // All new: 200 of 1,100. All from cash: 200 of 1,000. Half: 200 of 1,050.
  assert.deepEqual(effect(), { weight: 0.1, weightAfter: 200 / 1100, costBase: 100, newMoneyBase: 100 })
  assert.deepEqual(effect({ cashBase: 400 }), { weight: 0.1, weightAfter: 0.2, costBase: 100, newMoneyBase: 0 })
  assert.equal(effect({ cashBase: 50 }).weightAfter, 200 / 1050)
  // Cash below zero pays for nothing.
  assert.equal(effect({ cashBase: -50 }).newMoneyBase, 100)
  // The first purchase of an empty portfolio is all of it.
  assert.deepEqual(effect({ heldBase: 0, totalBase: 0 }), { weight: 0, weightAfter: 1, costBase: 100, newMoneyBase: 100 })
  // Without units or a price, only today's weight; a holding without a price, nothing.
  assert.deepEqual(effect({ quantity: null }), { weight: 0.1, weightAfter: null, costBase: null, newMoneyBase: null })
  assert.equal(effect({ priceBase: null }).weightAfter, null)
  assert.deepEqual([effect({ heldBase: null }).weight, effect({ heldBase: null }).weightAfter], [null, null])
})

const providers = () => fakeProviders({ closes: { AAPL: [{ date: '2026-12-08', close: 200 }], 'VWCE.DE': [{ date: '2026-12-08', close: 100 }] }, rates: [{ currency: 'USD', date: '2026-12-08', perEur: 2 }] })

async function start({ ok }) {
  const { account } = await ok('POST', '/api/accounts', { name: 'Broker', currency: 'EUR' })
  const { asset: fund } = await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'VWCE.DE' })
  const { asset: stock } = await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'AAPL' })
  await ok('POST', '/api/transactions', { accountId: account.id, assetId: fund.id, type: 'buy', date: '2026-12-01', quantity: 9, price: 100 })
  await ok('PATCH', `/api/assets/${stock.id}`, { valueEstimate: 250 })
  await ok('POST', '/api/market-data/refresh', {})
  return { account, fund, stock }
}

test('a decision keeps what was known that day, not what the request says nor what changes later', () => withApp({ providers: providers() }, async (app) => {
  const { ok, base } = app
  const { stock } = await start(app)
  const review = await ok('GET', `/api/portfolio/assets/${stock.id}/purchase?quantity=1`)
  // One unit at 200 USD is 100 EUR, beside 900 EUR.
  assert.deepEqual([review.price, review.currency, review.valueEstimate, review.weight, review.weightAfter, review.costBase], [200, 'USD', 250, 0, 0.1, 100])

  const { decision } = await ok('POST', '/api/decisions', { assetId: stock.id, choice: 'pass', reason: '  Too dear.  ', quantity: 1, price: 1, valueEstimate: 1, date: '2020-01-01' })
  assert.deepEqual([decision.price, decision.valueEstimate, decision.reason, decision.weightAfter, decision.choice], [200, 250, 'Too dear.', 0.1, 'pass'])
  assert.notEqual(decision.date, '2020-01-01')
  await ok('PATCH', `/api/assets/${stock.id}`, { valueEstimate: 400 })
  assert.equal((await ok('GET', `/api/decisions?asset=${stock.id}`)).decisions[0].valueEstimate, 250)

  const status = async (method, path, body) => (await fetch(`${base}${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })).status
  assert.equal(await status('POST', '/api/decisions', { assetId: stock.id, choice: 'buy', reason: ' ' }), 400)
  assert.equal(await status('POST', '/api/decisions', { assetId: stock.id, choice: 'maybe', reason: 'x' }), 400)
  assert.equal(await status('POST', '/api/decisions', { assetId: 999, choice: 'buy', reason: 'x' }), 404)
  assert.equal(await status('GET', `/api/portfolio/assets/${stock.id}/purchase?quantity=-1`), 400)
  assert.equal(await status('PATCH', `/api/decisions/${decision.id}`, { reason: 'other' }), 405)
  assert.equal(await status('DELETE', `/api/decisions/${decision.id}`), 204)
  assert.equal(await status('DELETE', `/api/decisions/${decision.id}`), 404)
}))

test('a buy can name its decision, several can share one, and nothing else can', () => withApp({ providers: providers() }, async (app) => {
  const { ok, base } = app
  const { account, fund, stock } = await start(app)
  const decide = async (assetId, choice) => (await ok('POST', '/api/decisions', { assetId, choice, reason: 'Good business.' })).decision
  const yes = await decide(stock.id, 'buy')
  const no = await decide(stock.id, 'pass')
  const buy = { accountId: account.id, assetId: stock.id, type: 'buy', date: '2026-12-08', quantity: 1, price: 200 }
  const post = async (body) => (await fetch(`${base}/api/transactions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).status

  const { transaction } = await ok('POST', '/api/transactions', { ...buy, decisionId: yes.id })
  const { transaction: second } = await ok('POST', '/api/transactions', { ...buy, decisionId: yes.id })
  assert.equal((await ok('POST', '/api/transactions', buy)).transaction.decisionId, null)
  assert.equal(await post({ ...buy, decisionId: no.id }), 400)
  assert.equal(await post({ ...buy, assetId: fund.id, decisionId: yes.id }), 400)
  assert.equal(await post({ ...buy, type: 'sell', decisionId: yes.id }), 400)
  assert.equal(await post({ ...buy, decisionId: 999 }), 400)
  const buys = async () => (await ok('GET', `/api/decisions?asset=${stock.id}`)).decisions.find((entry) => entry.id === yes.id).buys.map((entry) => entry.id)
  assert.deepEqual(await buys(), [transaction.id, second.id])

  // An edit keeps it; another asset or type drops it.
  assert.equal((await ok('PATCH', `/api/transactions/${transaction.id}`, { price: 201 })).transaction.decisionId, yes.id)
  assert.equal((await ok('PATCH', `/api/transactions/${second.id}`, { assetId: fund.id })).transaction.decisionId, null)
  assert.deepEqual(await buys(), [transaction.id])

  // Deleting the decision leaves the buy.
  await fetch(`${base}/api/decisions/${yes.id}`, { method: 'DELETE' })
  assert.equal((await ok('GET', `/api/transactions/${transaction.id}`)).transaction.decisionId, null)
}))
