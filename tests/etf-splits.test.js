import assert from 'node:assert/strict'
import test from 'node:test'

import { parseTmxEtf, splitProblem } from '../src/server/market-data/etf-splits.js'
import { fakeProviders, withApp } from './helpers/app.js'

// As TMX gave them on 2026-12-10, trimmed.
const VFV = {
  sectors: [{ name: 'Technology', percent: 45.63 }, { name: 'Financial Services', percent: 11.03 }, { name: 'Consumer Cyclical', percent: 9.45 }, { name: 'Healthcare', percent: 9.05 }, { name: 'Industrials', percent: 7.69 }, { name: 'Communication Services', percent: 4.34 }, { name: 'Consumer Defensive', percent: 3.61 }, { name: 'Energy', percent: 2.77 }, { name: 'Utilities', percent: 1.88 }, { name: 'Real Estate', percent: 1.7 }, { name: 'Basic Materials', percent: 1.56 }, { name: 'Other', percent: 1.29 }],
  regions: [{ name: 'United States', percent: 96.73 }, { name: 'Euro', percent: 2.05 }, { name: 'Canada', percent: 0.4 }, { name: 'Europe ex Euro', percent: 0.31 }, { name: 'Other', percent: 0.2 }, { name: 'Latin America and Caribbean', percent: 0.15 }, { name: 'Africa', percent: 0.1 }, { name: 'Asia', percent: 0.06 }]
}
const HHIS = {
  sectors: [{ name: 'Technology', percent: 52.45 }, { name: 'Industrials', percent: 24.47 }, { name: 'Other', percent: 23.08 }],
  regions: [{ name: 'Canada', percent: 65.97 }, { name: 'United States', percent: 39.57 }, { name: 'Other', percent: -5.54 }]
}

test('TMX sector names become GICS; regions keep their names; bad rows are dropped', () => {
  const split = parseTmxEtf({ ...VFV, sectors: [...VFV.sectors, { name: 'Technology', percent: 'x' }, { percent: 3 }, { name: 'Crypto', percent: 0 }] })
  assert.deepEqual(split.sectors.slice(0, 4).map((row) => row.name), ['Information Technology', 'Financials', 'Consumer Discretionary', 'Health Care'])
  assert.equal(split.sectors.find((row) => row.name === 'Other').weight, 1.29) // "Crypto" at 0 joins Other
  assert.deepEqual(split.countries.slice(0, 3), [{ name: 'United States', weight: 96.73 }, { name: 'Euro', weight: 2.05 }, { name: 'Canada', weight: 0.4 }])
  assert.equal(split.reason, null)
  assert.equal(parseTmxEtf({ sectors: [], regions: [] }), null)
})

test('a split that cannot describe the fund says why', () => {
  assert.equal(parseTmxEtf(HHIS).reason, 'negative')
  assert.equal(splitProblem({ sectors: [{ name: 'Energy', weight: 70 }, { name: 'Other', weight: 30 }], countries: [] }), 'other')
  assert.equal(splitProblem({ sectors: [{ name: 'Energy', weight: 80 }, { name: 'Other', weight: 20 }], countries: [] }), null)
  assert.equal(splitProblem({ sectors: [{ name: 'Energy', weight: 97 }], countries: [] }), 'total')
  assert.equal(splitProblem({ sectors: [], countries: [{ name: 'Canada', weight: 102.5 }] }), 'total')
})

async function hold(ok, providerId, quantity, price) {
  const accounts = (await ok('GET', '/api/accounts')).accounts
  if (!accounts.length) await ok('PATCH', '/api/profile', { baseCurrency: 'CAD' })
  const account = accounts[0] ?? (await ok('POST', '/api/accounts', { name: 'Broker', currency: 'CAD' })).account
  const asset = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId })).asset
  await ok('POST', '/api/transactions', { accountId: account.id, assetId: asset.id, type: 'buy', date: '2026-12-01', quantity, price })
  return asset
}

const closes = { 'VFV.TO': [{ date: '2026-12-08', close: 100 }], 'HHIS.TO': [{ date: '2026-12-08', close: 10 }] }

test('a held TSX ETF gets its split from TMX; an unreliable one stays Not set and says why', () => {
  const calls = []
  return withApp({ providers: fakeProviders({ closes, etfs: { VFV, HHIS }, calls }) }, async ({ ok, server }) => {
    const vfv = await hold(ok, 'VFV.TO', 10, 90)
    const hhis = await hold(ok, 'HHIS.TO', 100, 9)
    await server.refreshMarketData()
    const vfvSplit = await ok('GET', `/api/assets/${vfv.id}/breakdown`)
    assert.equal(vfvSplit.breakdown, null)
    assert.equal(vfvSplit.market.source, 'tmx')
    assert.equal(vfvSplit.market.fetchedAt, '2026-12-08')
    assert.equal(vfvSplit.market.reason, null)
    assert.equal((await ok('GET', `/api/assets/${hhis.id}/breakdown`)).market.reason, 'negative')

    // 1000 in VFV spread over its split; 1000 in HHIS Not set.
    const { allocation } = await ok('GET', '/api/portfolio/summary')
    const sector = Object.fromEntries(allocation.sector.map((slice) => [slice.label, Math.round(slice.valueBase * 10) / 10]))
    assert.equal(sector['Information Technology'], 456.3)
    assert.equal(sector['Not set'], 1000)
    const country = Object.fromEntries(allocation.country.map((slice) => [slice.label, Math.round(slice.valueBase * 10) / 10]))
    assert.equal(country['United States'], 967.3)
    assert.equal(country.Euro, 20.5)

    // The owner's split wins; clearing it returns to TMX's.
    await ok('PUT', `/api/assets/${vfv.id}/breakdown`, { sectors: [{ name: 'Information Technology', weight: 100 }] })
    const owned = (await ok('GET', '/api/portfolio/summary')).allocation.sector.find((slice) => slice.label === 'Information Technology')
    assert.equal(Math.round(owned.valueBase), 1000)
    // Without countries of its own, TMX's countries stay.
    const kept = Object.fromEntries((await ok('GET', '/api/portfolio/summary')).allocation.country.map((slice) => [slice.label, Math.round(slice.valueBase * 10) / 10]))
    assert.equal(kept['United States'], 967.3)
    await ok('DELETE', `/api/assets/${vfv.id}/breakdown`)
    const back = (await ok('GET', '/api/portfolio/summary')).allocation.sector.find((slice) => slice.label === 'Information Technology')
    assert.equal(Math.round(back.valueBase * 10) / 10, 456.3)

    // One request each time an ETF without a split is added, then the weekly
    // one; a second full refresh within the week asks nothing.
    const asked = () => calls.filter((call) => call.source === 'etf-splits').length
    assert.equal(asked(), 3)
    await server.refreshMarketData()
    await ok('POST', '/api/transactions', { accountId: (await ok('GET', '/api/accounts')).accounts[0].id, assetId: vfv.id, type: 'buy', date: '2026-12-02', quantity: 1, price: 90 })
    assert.equal(asked(), 3)
  })
})

// With market data off nothing refreshes at all (market-data.test.js), so no split is fetched.
test('a TMX failure is reported in the refresh status', () => {
  const calls = []
  return withApp({ providers: fakeProviders({ closes, etfs: { VFV }, fail: new Set(['etf-splits']), calls }) }, async ({ ok, server }) => {
    await hold(ok, 'VFV.TO', 10, 90)
    const status = await server.refreshMarketData()
    assert.ok(status.errors.some((error) => error.symbol === 'ETF splits'))
  })
})
