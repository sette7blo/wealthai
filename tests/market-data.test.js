import assert from 'node:assert/strict'
import test from 'node:test'

import { fakeProviders, withApp } from './helpers/app.js'

test('a refresh fetches from the first trade, then only what is new', () => {
  const calls = []
  const providers = fakeProviders({ calls, closes: { 'VWCE.DE': [{ date: '2026-01-01', close: 1 }, { date: '2026-03-02', close: 1.5 }, { date: '2026-12-08', close: 2 }, { date: '2026-12-09', close: 3 }] }, rates: [{ currency: 'USD', date: '2026-12-08', perEur: 1.1 }] })
  return withApp({ providers }, async ({ ok }) => {
    const account = (await ok('POST', '/api/accounts', { name: 'Broker', currency: 'EUR' })).account
    const asset = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'VWCE.DE' })).asset
    await ok('POST', '/api/transactions', { accountId: account.id, assetId: asset.id, type: 'buy', date: '2026-03-01', quantity: 1, price: 1 })
    calls.length = 0
    const { run } = await ok('POST', '/api/market-data/refresh')
    assert.deepEqual(run.errors, [])
    assert.equal(run.updated, 1)
    // The background refreshes on adding the asset and the trade already
    // stored from the first trade up to today.
    assert.deepEqual(calls.map((call) => [call.source, call.from]), [['fx', '2026-12-08'], ['yahoo', '2026-12-08']])
    const { prices } = await ok('GET', `/api/assets/${asset.id}/prices`)
    // Five years back from adding the asset; closes after today are dropped.
    assert.deepEqual(prices.map((price) => price.date), ['2026-01-01', '2026-03-02', '2026-12-08'])
    const { currencies } = await ok('GET', '/api/currencies')
    assert.deepEqual(currencies, ['EUR', 'USD'])
  })
})

test('one failing source is reported and does not stop the others', () => withApp({ providers: fakeProviders({ fail: new Set(['fx', 'AAPL']), closes: { 'VWCE.DE': [{ date: '2026-12-08', close: 2 }] } }) }, async ({ ok }) => {
  await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'AAPL' })
  await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'VWCE.DE' })
  const { run } = await ok('POST', '/api/market-data/refresh')
  assert.equal(run.assets, 2)
  assert.equal(run.updated, 1)
  assert.deepEqual(run.errors.map((error) => error.symbol), ['Exchange rates', 'AAPL'])
  const status = await ok('GET', '/api/market-data/status')
  assert.equal(status.lastRun.updated, 1)
  assert.equal(status.running, false)
}))

test('a manual price wins over fetched ones and can be removed', () => withApp({ providers: fakeProviders({ closes: { 'VWCE.DE': [{ date: '2026-12-08', close: 2 }] } }) }, async ({ ok, api }) => {
  const asset = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'VWCE.DE' })).asset
  await ok('POST', `/api/assets/${asset.id}/prices`, { date: '2026-12-08', close: 5 })
  await ok('POST', '/api/market-data/refresh')
  assert.deepEqual((await ok('GET', `/api/assets/${asset.id}/prices`)).prices, [{ date: '2026-12-08', close: 5, source: 'manual' }])
  assert.equal((await api('POST', `/api/assets/${asset.id}/prices`, { date: '2026-12-09', close: 5 })).status, 400)
  assert.equal((await api('POST', `/api/assets/${asset.id}/prices`, { close: -1 })).status, 400)
  assert.equal((await api('DELETE', `/api/assets/${asset.id}/prices/2026-12-08`)).status, 204)
  // The source's close for that day is back, and it is not one to remove.
  assert.deepEqual((await ok('GET', `/api/assets/${asset.id}/prices`)).prices, [{ date: '2026-12-08', close: 2, source: 'yahoo' }])
  assert.equal((await api('DELETE', `/api/assets/${asset.id}/prices/2026-12-08`)).status, 404)
}))

test('a manual asset is priced by hand only', () => {
  const calls = []
  return withApp({ providers: fakeProviders({ calls }) }, async ({ ok }) => {
    const asset = (await ok('POST', '/api/assets', { provider: 'manual', symbol: 'flat', name: 'Flat', kind: 'other', currency: 'EUR' })).asset
    assert.equal(asset.symbol, 'FLAT')
    await ok('POST', '/api/market-data/refresh')
    assert.equal(calls.filter((call) => call.source !== 'fx').length, 0)
  })
})

test('search checks its input; turned off, market data says so', async () => {
  await withApp(async ({ ok, api }) => {
    assert.equal((await ok('GET', '/api/market-data/search?source=yahoo&q=vwce')).results[0].providerId, 'VWCE.DE')
    assert.equal((await api('GET', '/api/market-data/search?source=bing&q=x')).status, 400)
    assert.equal((await api('GET', '/api/market-data/search?q=')).status, 400)
  })
  await withApp({ env: { MARKET_DATA_ENABLED: 'false' } }, async ({ ok, api }) => {
    assert.equal((await ok('GET', '/api/capabilities')).marketData, false)
    assert.equal((await api('POST', '/api/market-data/refresh')).status, 409)
    assert.equal((await api('POST', '/api/assets', { provider: 'yahoo', providerId: 'AAPL' })).status, 409)
    assert.equal((await api('POST', '/api/assets', { provider: 'manual', symbol: 'X', name: 'X', currency: 'EUR' })).status, 201)
  })
})

test('history goes back five years for stocks, a year for coins, once', () => {
  const calls = []
  const providers = fakeProviders({ calls, closes: { 'VWCE.DE': [{ date: '2023-06-01', close: 1 }, { date: '2026-12-08', close: 2 }], bitcoin: [{ date: '2026-12-08', close: 3 }] } })
  return withApp({ providers }, async ({ ok }) => {
    await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'VWCE.DE' })
    await ok('POST', '/api/assets', { provider: 'coingecko', providerId: 'bitcoin', currency: 'EUR' })
    const priced = () => calls.filter((call) => call.source === 'yahoo' || call.source === 'coingecko').map((call) => [call.id, call.from])
    const first = priced()
    assert.deepEqual(first, [['VWCE.DE', '2021-12-08'], ['bitcoin', '2025-12-08']])
    calls.length = 0
    // The sources had less than asked; the next run asks only for new days.
    await ok('POST', '/api/market-data/refresh')
    assert.deepEqual(priced().sort(), [['VWCE.DE', '2026-12-08'], ['bitcoin', '2026-12-08']])
  })
})

test('a trade older than the stored prices fetches back to it', () => {
  const calls = []
  const providers = fakeProviders({ calls, closes: { 'VWCE.DE': [{ date: '2026-11-10', close: 1 }, { date: '2026-12-08', close: 2 }] } })
  return withApp({ providers }, async ({ ok }) => {
    const account = (await ok('POST', '/api/accounts', { name: 'Broker', currency: 'EUR' })).account
    const asset = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'VWCE.DE' })).asset
    await ok('POST', '/api/market-data/refresh')
    calls.length = 0
    await ok('POST', '/api/transactions', { accountId: account.id, assetId: asset.id, type: 'buy', date: '2020-01-15', quantity: 1, price: 1 })
    await ok('POST', '/api/market-data/refresh')
    assert.ok(calls.some((call) => call.source === 'yahoo' && call.from === '2020-01-15'), JSON.stringify(calls))
  })
})
