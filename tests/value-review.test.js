import assert from 'node:assert/strict'
import test from 'node:test'
import { DatabaseSync } from 'node:sqlite'

import { MIGRATIONS, runMigrations } from '../src/server/db/migrations.js'
import { markValueTest, valueReview } from '../src/server/portfolio/value-review.js'
import { fakeProviders, quiet, withApp } from './helpers/app.js'

const review = (over = {}) => valueReview({ valuedOn: '2026-06-10', results: [], years: [], today: '2026-12-08', ...over })

test('a value needs checking after results, a fiscal year since, or a year', () => {
  assert.equal(review(), null)
  assert.equal(review({ valuedOn: null }), null)
  assert.deepEqual(review({ results: ['2026-05-01', '2026-08-01', '2026-11-01', '2027-02-01'] }), { reason: 'results', date: '2026-11-01', valuedOn: '2026-06-10' })
  // The same day counts as seen; results of today count from tomorrow.
  assert.equal(review({ results: ['2026-06-10', '2026-12-08'] }), null)
  assert.deepEqual(review({ years: ['2025-12-31', '2026-09-30'] }), { reason: 'year', date: '2026-09-30', valuedOn: '2026-06-10' })
  assert.equal(review({ valuedOn: '2025-12-08' }), null)
  assert.deepEqual(review({ valuedOn: '2025-12-07' }), { reason: 'age', date: null, valuedOn: '2025-12-07' })
})

test('the price test keeps its result and says its value is old', () => {
  const list = { stages: [{ key: 'price', passed: true, tests: [{ key: 'earningsYield', passed: true }, { key: 'belowValue', passed: true, value: 0.3 }] }] }
  assert.deepEqual(markValueTest(list, { reason: 'age' }).stages[0], { key: 'price', passed: true, tests: [{ key: 'earningsYield', passed: true }, { key: 'belowValue', passed: true, value: 0.3, review: true }] })
  assert.equal(markValueTest(list, null), list)
  assert.equal(markValueTest(null, { reason: 'age' }), null)
})

test('values are kept by day with the price, confirmed and removed', () => {
  let day = '2025-01-10'
  const providers = fakeProviders({ closes: { AAPL: [{ date: '2025-01-09', close: 200 }] }, events: {}, earningsDates: { AAPL: { date: '2025-02-03', estimated: true } } })
  return withApp({ providers, today: () => day }, async ({ ok, base }) => {
    const { asset } = await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'AAPL' })
    await ok('POST', '/api/market-data/refresh', {})
    const path = `/api/assets/${asset.id}`
    const confirm = () => fetch(`${base}${path}/confirm-value`, { method: 'POST' })
    const view = () => ok('GET', `/api/portfolio/assets/${asset.id}/owner`)
    assert.equal((await confirm()).status, 409)

    // A second change on one day replaces the first; confirming it adds nothing.
    await ok('PATCH', path, { valueEstimate: 240, watched: true })
    await ok('PATCH', path, { valueEstimate: 250 })
    await confirm()
    assert.deepEqual((await view()).valueHistory, [{ date: '2025-01-10', action: 'set', value: 250, price: 200, currency: 'USD' }])

    // An estimated results day is not a report.
    day = '2025-03-01'
    assert.equal((await view()).valueReview, null)
    day = '2026-02-01'
    assert.equal((await view()).valueReview.reason, 'age')
    assert.equal((await ok('GET', '/api/portfolio/watchlist')).rows[0].valueReview.reason, 'age')
    assert.equal((await ok('GET', `/api/portfolio/assets/${asset.id}/purchase`)).valueReview.reason, 'age')

    // Saving the same value is not confirming it.
    await ok('PATCH', path, { valueEstimate: 250, thesis: 'Lasts.' })
    assert.equal((await view()).valueReview.reason, 'age')
    const confirmed = (await (await confirm()).json()).asset
    assert.deepEqual([confirmed.valueEstimate, confirmed.valueEstimateDate, confirmed.valueConfirmedDate], [250, '2025-01-10', '2026-02-01'])
    assert.equal((await view()).valueReview, null)

    day = '2026-03-01'
    assert.equal((await ok('PATCH', path, { valueEstimate: 180 })).asset.valueConfirmedDate, null)
    day = '2026-04-01'
    await ok('PATCH', path, { valueEstimate: null })
    const last = await view()
    assert.deepEqual(last.valueHistory.map(({ date, action, value }) => [date, action, value]), [['2026-04-01', 'removed', null], ['2026-03-01', 'set', 180], ['2026-02-01', 'confirmed', 250], ['2025-01-10', 'set', 250]])
    assert.equal(last.valueReview, null)
  })
})

test('values set before are kept with the price of their day', () => {
  const db = new DatabaseSync(':memory:')
  quiet(() => runMigrations(db, MIGRATIONS.filter((migration) => migration.version < 27)))
  db.exec(`
    INSERT INTO assets (id, symbol, name, kind, currency, provider, provider_id, value_estimate, value_estimate_date) VALUES (1, 'A', 'A', 'stock', 'USD', 'yahoo', 'A', 50, '2026-01-04'), (2, 'B', 'B', 'stock', 'USD', 'yahoo', 'B', 9, '2026-01-04'), (3, 'C', 'C', 'stock', 'USD', 'yahoo', 'C', NULL, NULL);
    INSERT INTO prices (asset_id, date, close, source) VALUES (1, '2026-01-02', 40, 'yahoo'), (1, '2026-01-05', 45, 'yahoo');
  `)
  quiet(() => runMigrations(db))
  assert.deepEqual(db.prepare('SELECT asset_id, date, action, value, price FROM value_estimates ORDER BY asset_id').all().map((row) => ({ ...row })), [
    { asset_id: 1, date: '2026-01-04', action: 'set', value: 50, price: 40 },
    { asset_id: 2, date: '2026-01-04', action: 'set', value: 9, price: null }])
})
