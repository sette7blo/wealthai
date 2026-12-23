import assert from 'node:assert/strict'
import test from 'node:test'

import { cards, crossings, gaps, occasions } from '../src/server/moments/rules.js'
import { portfolioView } from '../src/server/adviser/views.js'
import { fakeProviders, withApp } from './helpers/app.js'

const asset = (over = {}) => ({ id: 1, symbol: 'AAPL', name: 'Apple', kind: 'stock', currency: 'USD', held: true, watched: false, weight: 0.1, price: 100, value: null, review: null, thesis: 'Good', reports: [], mer: null, figuresTo: '2025-12-31', ...over })
const crossed = (over, limits = {}, largestShare = null) => crossings({ assets: [asset(over)], limits: new Map([[1, limits]]), largestShare }).filter((entry) => entry.crossed).map((entry) => entry.kind)
const today = '2026-12-23'

test('a limit is crossed past it, not at it, and is back only 2% the other way', () => {
  assert.deepEqual(crossed({ price: 100 }, { priceBelow: 100, priceAbove: 100 }), [])
  assert.deepEqual(crossed({ price: 99.99 }, { priceBelow: 100 }), ['priceBelow'])
  assert.deepEqual(crossed({ price: 100.01 }, { priceAbove: 100 }), ['priceAbove'])
  assert.deepEqual(crossed({ price: null }, { priceBelow: 100, priceAbove: 1 }), [])
  const back = (price, limits) => crossings({ assets: [asset({ price })], limits: new Map([[1, limits]]) })[0].back
  assert.deepEqual([back(101, { priceBelow: 100 }), back(102, { priceBelow: 100 }), back(99, { priceAbove: 100 }), back(98, { priceAbove: 100 }), back(null, { priceAbove: 100 })], [false, true, false, true, false])
})

test('the largest share is for holdings that are not funds; an asset\'s own wins', () => {
  assert.deepEqual(crossed({ weight: 0.3 }, {}, 0.2), ['share'])
  assert.deepEqual(crossed({ weight: 0.3, kind: 'etf' }, {}, 0.2), [])
  assert.deepEqual(crossed({ weight: 0.3, kind: 'etf' }, { shareAbove: 0.25 }), ['share'])
  assert.deepEqual(crossed({ weight: 0.3 }, { shareAbove: 0.4 }, 0.2), [])
  assert.deepEqual(crossed({ weight: null }, {}, 0.2), [])
})

test('a price below the value by the margin wanted tells, unless the value itself needs checking', () => {
  assert.deepEqual(crossed({ value: 120 }), ['belowValue'])
  assert.deepEqual(crossed({ value: 120, held: false, watched: true }), ['belowValue'])
  assert.deepEqual(crossed({ value: 120, held: false }), [])
  assert.deepEqual(crossed({ value: 90 }), [])
  const wanted = (value) => crossings({ assets: [asset({ value })], limits: new Map(), marginWanted: 0.25 })[0]
  assert.deepEqual([wanted(130).crossed, wanted(140).crossed, wanted(140).key], [false, true, 'belowValue:1:105'])
  assert.deepEqual(crossed({ value: 120, review: { reason: 'age', valuedOn: '2025-01-01' } }), [])
})

test('results are told from the day after for 30 days, and only the latest', () => {
  const told = (reports, over = {}) => occasions({ assets: [asset({ value: 90, reports, ...over })], today }).map((entry) => entry.key)
  assert.deepEqual(told(['2026-12-23']), [])
  assert.deepEqual(told(['2026-12-22']), ['reported:1:2026-12-22'])
  assert.deepEqual(told(['2026-11-23']), ['reported:1:2026-11-23'])
  assert.deepEqual(told(['2026-11-22', '2027-02-01']), [])
  assert.deepEqual(told(['2026-12-01', '2026-12-20']), ['reported:1:2026-12-20'])
  assert.deepEqual(told(['2026-12-20'], { held: false }), [])
})

test('loose ends of one kind are one card; dismissed ones are left out of it', () => {
  const found = occasions({ assets: [asset({ value: 90, thesis: null }), asset({ id: 2, symbol: 'TM', value: 90, thesis: ' ' }), asset({ id: 3, thesis: null, held: false, watched: true })], today })
  const [card, ...rest] = cards(found, new Set())
  assert.deepEqual([card.kind, card.keys, rest.length], ['reason', ['reason:1', 'reason:2'], 0])
  assert.deepEqual(cards(found, new Set(['reason:1'])).map((entry) => entry.assets[0].symbol), ['TM'])
  assert.deepEqual(cards(found, new Set(['reason:1', 'reason:2'])), [])
  const cheap = crossings({ assets: [asset({ value: 200 }), asset({ id: 2, symbol: 'TM', value: 400 })], limits: new Map(), marginWanted: 0.25 })
  const [below, ...others] = cards(cheap, new Set())
  // The furthest below first.
  assert.deepEqual([below.assets.map((entry) => [entry.symbol, entry.below]), below.figures, others.length], [[['TM', 0.75], ['AAPL', 0.5]], { margin: 0.25 }, 0])
  const old = occasions({ assets: [asset({ value: 90, review: { reason: 'age', valuedOn: '2025-01-01' } })], today })
  assert.deepEqual(old.map((entry) => entry.key), ['valueAge:1:2025-01-01'])
})

test('what is missing is asked only of what it applies to', () => {
  const missing = (over) => gaps(asset(over), today).map((gap) => gap.key)
  assert.deepEqual(missing({}), ['value:1'])
  assert.deepEqual(missing({ value: 90, figuresTo: null }), ['figures:1:none'])
  // 18 months: a year that ended in June 2025 is just recent enough.
  assert.deepEqual(missing({ value: 90, figuresTo: '2025-06-30' }), [])
  assert.deepEqual(missing({ value: 90, figuresTo: '2025-06-01' }), ['figures:1:2025-06-01'])
  assert.deepEqual(missing({ kind: 'etf', figuresTo: null }), ['fee:1'])
  assert.deepEqual(missing({ kind: 'etf', figuresTo: null, mer: 0 }), [])
  assert.deepEqual(missing({ kind: 'crypto', figuresTo: null }), [])
  assert.deepEqual(missing({ held: false, watched: true, thesis: null, figuresTo: null }), [])
})

async function start({ ok }) {
  const { account } = await ok('POST', '/api/accounts', { name: 'Broker', currency: 'EUR' })
  const { asset: stock } = await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'AAPL' })
  await ok('POST', '/api/transactions', { accountId: account.id, assetId: stock.id, type: 'buy', date: '2026-12-01', quantity: 1, price: 200 })
  await ok('PATCH', `/api/assets/${stock.id}`, { thesis: 'It earns well.', valueEstimate: 150 })
  await ok('POST', '/api/market-data/refresh', {})
  return stock
}
const providers = () => fakeProviders({ closes: { AAPL: [{ date: '2026-12-07', close: 200 }] }, rates: [{ currency: 'USD', date: '2026-12-07', perEur: 2 }], financials: { AAPL: { source: 'nasdaq', currency: 'USD', years: [{ periodEnd: '2026-09-30', figures: { netIncome: 50, equity: 100 } }], current: {} } } })

test('a dismissed crossing stays away while the price hovers, and is told again after it went back', () => withApp({ providers: providers() }, async (app) => {
  const { ok } = app
  const stock = await start(app)
  const kinds = async () => (await ok('GET', '/api/moments')).moments.map((entry) => entry.kind)
  const price = (close) => ok('POST', `/api/assets/${stock.id}/prices`, { date: '2026-12-08', close })
  assert.deepEqual(await kinds(), [])
  await ok('PUT', `/api/assets/${stock.id}/limits`, { priceBelow: 210 })
  const [card] = (await ok('GET', '/api/moments')).moments
  assert.deepEqual([card.kind, card.figures, card.assets[0].symbol], ['priceBelow', { limit: 210, price: 200 }, 'AAPL'])

  assert.deepEqual((await ok('POST', '/api/moments/dismiss', { keys: [...card.keys, 'reason:999'] })).moments, [])
  await price(212)
  await price(205)
  assert.deepEqual(await kinds(), [])
  await price(215)
  assert.deepEqual(await kinds(), [])
  await price(205)
  assert.deepEqual(await kinds(), ['priceBelow'])

  // Another limit is another crossing; none, nothing.
  await ok('POST', '/api/moments/dismiss', { keys: card.keys })
  await ok('PUT', `/api/assets/${stock.id}/limits`, { priceBelow: 208 })
  assert.deepEqual(await kinds(), ['priceBelow'])
  assert.deepEqual((await ok('PUT', `/api/assets/${stock.id}/limits`, {})).limits, { priceBelow: null, priceAbove: null, shareAbove: null })
  assert.deepEqual(await kinds(), [])
}))

test('limits are checked, a read key looks but does not change, and deleting an asset takes them along', () => withApp({ providers: providers() }, async (app) => {
  const { api, ok, db } = app
  const stock = await start(app)
  const path = `/api/assets/${stock.id}/limits`
  for (const wrong of [{ priceBelow: 0 }, { priceBelow: '5' }, { shareAbove: 20 }, { priceBelow: 10, priceAbove: 5 }]) assert.equal((await api('PUT', path, wrong)).status, 400)
  assert.equal((await api('PUT', '/api/assets/999/limits', { priceBelow: 1 })).status, 404)
  assert.equal((await api('POST', '/api/moments/dismiss', { keys: [] })).status, 400)
  assert.equal((await api('PATCH', '/api/profile', { largestShare: 0.95 })).status, 400)
  assert.equal((await ok('PATCH', '/api/profile', { largestShare: 0.2 })).profile.largestShare, 0.2)
  assert.deepEqual((await ok('GET', '/api/moments')).moments.map((entry) => [entry.kind, entry.figures]), [['share', { limit: 0.2, weight: 1 }]])

  const { asset: spare } = await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'TM' })
  await ok('PUT', `/api/assets/${spare.id}/limits`, { priceBelow: 5 })
  await ok('DELETE', `/api/assets/${spare.id}`)
  assert.equal(db.prepare('SELECT count(*) AS n FROM asset_limits').get().n, 0)

  const { key } = await ok('POST', '/api/api-keys', { name: 'reader', scope: 'read' })
  const headers = { authorization: `Bearer ${key}` }
  assert.equal((await api('GET', '/api/moments', undefined, headers)).status, 200)
  assert.equal((await api('PUT', path, { priceBelow: 5 }, headers)).status, 403)
}))

test('Omaha reads what each holding lacks, and nothing where nothing is', () => withApp({ providers: providers() }, async (app) => {
  const stock = await start(app)
  const summary = await app.ok('GET', '/api/portfolio/summary')
  const holding = (missing) => portfolioView(summary, { amounts: false, missing }).holdings[0]
  assert.deepEqual(holding(new Map([[stock.id, ['reason', 'figures']]])).missing, ['reason for owning it', 'recent company figures'])
  assert.equal('missing' in holding(new Map()), false)
}))
