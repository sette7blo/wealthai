import assert from 'node:assert/strict'
import test from 'node:test'

import { fakeProviders, withApp } from './helpers/app.js'

test('a coin without transactions can change its price currency; its prices are fetched again', () => {
  const calls = []
  const providers = fakeProviders({ calls, closes: { bitcoin: [{ date: '2026-12-07', close: 90000 }, { date: '2026-12-08', close: 91000 }], AAPL: [{ date: '2026-12-08', close: 200 }] } })
  return withApp({ providers }, async ({ ok, api, server }) => {
    const btc = (await ok('POST', '/api/assets', { provider: 'coingecko', providerId: 'bitcoin', currency: 'CAD' })).asset
    const aapl = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'AAPL' })).asset
    await server.refreshMarketData()
    await ok('PATCH', `/api/assets/${btc.id}`, { valueEstimate: 100000 })
    calls.length = 0

    const moved = (await ok('PATCH', `/api/assets/${btc.id}`, { currency: 'usd' })).asset
    assert.equal(moved.currency, 'USD')
    assert.equal(moved.valueEstimate, null)
    await server.refreshMarketData()
    // Asked again from the start of its history, in USD.
    const asked = calls.find((call) => call.source === 'coingecko' && call.id === 'bitcoin')
    assert.ok(asked && asked.from <= '2025-12-09')
    const { prices } = await ok('GET', `/api/assets/${btc.id}/prices`)
    assert.deepEqual(prices.map((row) => row.close), [90000, 91000])

    // The same currency is no change; a stock's or a coin with trades is refused.
    assert.equal((await ok('PATCH', `/api/assets/${btc.id}`, { currency: 'USD', name: 'Bitcoin' })).asset.currency, 'USD')
    assert.equal((await api('PATCH', `/api/assets/${aapl.id}`, { currency: 'CAD' })).status, 400)
    const account = (await ok('POST', '/api/accounts', { name: 'Wallet', currency: 'USD' })).account
    await ok('POST', '/api/transactions', { accountId: account.id, assetId: btc.id, type: 'buy', date: '2026-12-01', quantity: 0.1, price: 90000 })
    assert.equal((await api('PATCH', `/api/assets/${btc.id}`, { currency: 'EUR' })).status, 409)
  })
})
