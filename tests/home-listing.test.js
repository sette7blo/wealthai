import { test } from 'node:test'
import assert from 'node:assert/strict'

import { createDividendRepository } from '../src/server/db/repositories/dividends.js'
import { runMigrations } from '../src/server/db/migrations.js'
import { agreedRatio, createHomeListingProvider, isForeignReceipt, missingDividends, nameKey, pickHomeListing, receiptRatio } from '../src/server/market-data/home-listing.js'
import { DatabaseSync } from 'node:sqlite'
import { fakeProviders, withApp } from './helpers/app.js'

const close = (a, b) => Math.abs(a - b) < 1e-9

test('the shares per receipt are the price ratio, rounded within 5%', () => {
  assert.equal(receiptRatio(210.52, 21.37), 10)
  assert.equal(receiptRatio(43.24, 2.177), 20)
  assert.equal(receiptRatio(56.1, 56.1), 1)
  assert.equal(receiptRatio(5, 10.2), 0.5)
  assert.equal(receiptRatio(75, 10), null)
  assert.equal(receiptRatio(10, 0), null)
  assert.equal(receiptRatio(null, 10), null)
})

test("the home listing has the same name on an exchange of the company's country", () => {
  const quotes = [
    { symbol: 'LNVGY', quoteType: 'EQUITY', longname: 'Lenovo Group Limited' },
    { symbol: 'LHL.F', quoteType: 'EQUITY', longname: 'Lenovo Group Limited' },
    { symbol: '0992.HK', quoteType: 'EQUITY', longname: 'Lenovo Group Limited' }
  ]
  assert.equal(pickHomeListing(quotes, 'Lenovo Group Limited', 'China'), '0992.HK')
  assert.equal(pickHomeListing(quotes, 'Lenovo Group Ltd.', 'China'), null)
  assert.equal(pickHomeListing(quotes, 'Lenovo Group Limited', 'Atlantis'), null)
  const asset = { kind: 'stock', provider: 'yahoo', provider_id: 'TM', country: 'Japan' }
  assert.ok(isForeignReceipt(asset))
  assert.ok(!isForeignReceipt({ ...asset, country: 'United States' }))
  assert.ok(!isForeignReceipt({ ...asset, provider_id: '7203.T' }))
  assert.ok(!isForeignReceipt({ ...asset, kind: 'etf' }))
})

test('home dividends fill only the ex-dates the receipt lacks, converted on the ex-date', () => {
  const home = [{ exDate: '2025-03-28', amount: 500, currency: 'JPY' }, { exDate: '2025-09-29', amount: 450, currency: 'JPY' }]
  const convert = (amount, from, to, date) => (from === 'JPY' && to === 'USD' && date === '2025-09-29' ? amount / 150 : null)
  assert.deepEqual(missingDividends(home, ['2025-03-31'], convert, 'USD'), [{ exDate: '2025-09-29', amount: 3, currency: 'USD' }])
})

function routedFetch(routes) {
  return async (url) => {
    const route = routes.find(([pattern]) => pattern.test(url))
    return route ? new Response(JSON.stringify(route[1]), { status: 200 }) : new Response('{}', { status: 404 })
  }
}
const chart = (price, currency, dividends = {}) => ({ chart: { result: [{ meta: { currency, regularMarketPrice: price, regularMarketTime: 1765000000 }, timestamp: [1764900000], indicators: { quote: [{ close: [price] }] }, events: { dividends } }] } })

test("the provider finds Toyota's home listing, its ratio, shares and dividends", async () => {
  const fetchImpl = routedFetch([
    [/search\?q=Toyota/, { quotes: [{ symbol: 'TM', quoteType: 'EQUITY', longname: 'Toyota Motor Corporation' }, { symbol: '7203.T', quoteType: 'EQUITY', longname: 'Toyota Motor Corporation' }] }],
    [/chart\/7203\.T\?/, chart(3200, 'JPY', { a: { date: 1759104000, amount: 45 } })],
    [/chart\/JPYUSD%3DX\?/, chart(1 / 152, 'USD')],
    [/chart\/TM\?/, chart(210.5, 'USD')],
    [/timeseries\/7203\.T\?/, { timeseries: { result: [{ meta: { type: ['annualOrdinarySharesNumber'] }, annualOrdinarySharesNumber: [{ asOfDate: '2025-03-31', reportedValue: { raw: 13049e6 } }, { asOfDate: '2026-03-31', reportedValue: { raw: 13033e6 } }] }] } }]
  ])
  const found = await createHomeListingProvider(fetchImpl).lookup({ kind: 'stock', provider: 'yahoo', provider_id: 'TM', name: 'Toyota Motor Corporation', country: 'Japan' })
  assert.equal(found.symbol, '7203.T')
  assert.equal(found.ratio, 10)
  assert.equal(found.shares, 1303.3e6)
  assert.deepEqual(found.dividends, [{ exDate: '2025-09-29', amount: 450, currency: 'JPY' }])
  // No listing of that name at home: nothing.
  const none = routedFetch([[/search/, { quotes: [] }]])
  assert.equal(await createHomeListingProvider(none).lookup({ kind: 'stock', provider: 'yahoo', provider_id: 'TM', name: 'Toyota Motor Corporation', country: 'Japan' }), null)
})

test('names match without their accents', () => {
  assert.equal(nameKey('Industria de Diseño Textil, S.A.'), nameKey('Industria De Diseno Textil SA'))
  assert.equal(nameKey('A.P. Møller - Mærsk A/S'), nameKey('AP Moller Maersk AS'))
})

test('two ordinary listings must agree on the ratio; one at the receipt\'s price says nothing', () => {
  assert.equal(agreedRatio([0.25, 1, 0.25, null]), 0.25)
  assert.equal(agreedRatio([0.25, 1]), null)
  assert.equal(agreedRatio([0.25, 0.25, 0.5]), null)
  assert.equal(agreedRatio([1, 1, 1]), null)
})

test("without its home listing, a receipt's shares come from the company's other listings", async () => {
  const name = 'Industria de Diseño Textil, S.A.'
  const quote = (symbol, longname = name) => ({ symbol, quoteType: 'EQUITY', longname })
  const routes = (quotes) => routedFetch([
    [/search\?q=Industria%20de%20Diseno%20Textil&/, { quotes }],
    [/chart\/IDEXY\?/, chart(15.58, 'USD')],
    [/chart\/EURUSD%3DX\?/, chart(1.0542, 'USD')],
    [/chart\/IXD1\.(HM|SG)\?/, chart(59.8, 'EUR')],
    [/chart\/IXD2\.SG\?/, chart(14.6, 'EUR')],
    [/chart\/ITXR\.(NE|SA)\?/, chart(2, 'EUR')],
    [/timeseries\/IDEXY\?/, { timeseries: { result: [{ annualOrdinarySharesNumber: [{ asOfDate: '2026-01-31', reportedValue: { raw: 3116e6 } }] }] } }]
  ])
  const asset = { kind: 'stock', provider: 'yahoo', provider_id: 'IDEXY', name, country: null }
  const count = (quotes, change = {}) => createHomeListingProvider(routes(quotes)).shareCount({ ...asset, ...change })
  const listings = [quote('IDEXY'), quote('IXD1.HM', 'Industria De Diseno Textil SA'), quote('IXD2.SG'), quote('IXD1.SG')]
  assert.deepEqual(await count(listings), { ratio: 0.25, shares: 12464e6 })
  // Receipts listed elsewhere have ratios of their own: not counted.
  assert.equal(await count([quote('IDEXY'), quote('ITXR.NE'), quote('ITXR.SA')]), null)
  assert.equal(await count(listings.slice(0, 3)), null)
  assert.equal(await count(listings, { country: 'United States' }), null)
  assert.equal(await count(listings, { provider_id: 'ITX.MC' }), null)
})

test("an estimated dividend gives way to the receipt's own", () => {
  const db = new DatabaseSync(':memory:')
  db.exec('PRAGMA foreign_keys = OFF')
  runMigrations(db)
  const dividends = createDividendRepository(db)
  dividends.replaceHome(1, [{ exDate: '2026-03-30', amount: 3.2, currency: 'USD' }, { exDate: '2026-09-29', amount: 3.3, currency: 'USD' }])
  dividends.upsert(1, [{ exDate: '2026-03-31', amount: 3.1, currency: 'USD' }], 'yahoo')
  // The same ex-date: the receipt's amount and source.
  dividends.upsert(1, [{ exDate: '2026-09-29', amount: 3.25, currency: 'USD' }], 'yahoo')
  assert.deepEqual(dividends.allDividends().map((row) => [row.ex_date, row.amount, row.source]), [['2026-03-31', 3.1, 'yahoo'], ['2026-09-29', 3.25, 'yahoo']])
})

test('a watched ADR gets its missing dividends and, without another count, its shares from home', () => {
  const day = (offset) => new Date(Date.parse('2026-12-08T00:00:00Z') + offset * 86_400_000).toISOString().slice(0, 10)
  const providers = fakeProviders({
    closes: { TM: [{ date: day(-1), close: 200 }] },
    rates: [{ currency: 'USD', date: day(-400), perEur: 1 }, { currency: 'JPY', date: day(-400), perEur: 160 }],
    profiles: { TM: { country: 'Japan', sector: null } },
    dividends: { TM: [{ exDate: day(-330), amount: 3, currency: 'USD' }] },
    financials: { TM: { source: 'yahoo', currency: 'USD', years: [{ periodEnd: '2026-03-31', figures: { netIncome: 2600, equity: 26000 } }], current: {} } },
    homes: { TM: { symbol: '7203.T', ratio: 10, shares: 130, dividends: [{ exDate: day(-332), amount: 480, currency: 'JPY' }, { exDate: day(-150), amount: 500, currency: 'JPY' }, { exDate: day(30), amount: 500, currency: 'JPY' }] } }
  })
  return withApp({ providers }, async ({ ok, server }) => {
    const tm = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'TM' })).asset
    await ok('PATCH', `/api/assets/${tm.id}`, { watched: true })
    await server.refreshMarketData()
    const row = (await ok('GET', '/api/portfolio/watchlist')).rows.find((entry) => entry.asset.symbol === 'TM')
    // 3 of its own and 500 yen at 160 to the dollar, 3.125: 6.125 on 200; the
    // home dividend two days from its own and the one to come are left out.
    assert.ok(close(row.dividendYield, 6.125 / 200))
    const view = await ok('GET', `/api/portfolio/assets/${tm.id}/owner`)
    assert.equal(view.figures.current.shares, 130)
    assert.equal(view.figures.current.sharesPerReceipt, 10)
    assert.ok(close(view.figures.current.eps, 20))
  })
})

test('a watched receipt of unknown country gets per-share figures from its other listings', () => {
  const providers = fakeProviders({
    closes: { TM: [{ date: '2026-12-07', close: 16 }] },
    financials: { TM: { source: 'yahoo', currency: 'USD', years: [{ periodEnd: '2026-01-31', figures: { netIncome: 6400, equity: 20000 } }], current: {} } }
  })
  providers.homeListing = { lookup: async () => null, shareCount: async () => ({ ratio: 0.25, shares: 12800 }) }
  return withApp({ providers }, async ({ ok, server }) => {
    const { asset } = await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'TM' })
    await ok('PATCH', `/api/assets/${asset.id}`, { watched: true })
    await server.refreshMarketData()
    const { current } = (await ok('GET', `/api/portfolio/assets/${asset.id}/owner`)).figures
    assert.equal(current.sharesPerReceipt, 0.25)
    assert.ok(close(current.eps, 0.5))
    assert.ok(close(current.earningsYield, 0.5 / 16))
  })
})
