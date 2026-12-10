import assert from 'node:assert/strict'
import test from 'node:test'

import { dividendRecord } from '../src/server/income/record.js'
import { mergeEchoes } from '../src/server/market-data/events.js'
import { fakeProviders, withApp } from './helpers/app.js'

const ev = (exDate, payDate, amount = 0.25) => ({ exDate, payDate, amount, currency: 'USD', source: 'nasdaq' })
const EVENTS = [ev('2025-11-10', '2025-11-13', 0.24), ev('2026-02-09', '2026-02-12'), ev('2026-05-11', '2026-05-14'), ev('2026-08-10', '2026-08-13'), ev('2026-11-10', '2026-11-13'), ev('2026-12-01', '2026-12-20')]

test('each past dividend says whether it was recorded; years add up; the next ones follow', () => {
  const transactions = [
    { account_id: 1, asset_id: 7, type: 'buy', date: '2026-01-05', quantity: 10 },
    { account_id: 1, asset_id: 7, type: 'dividend', date: '2026-02-12', amount: 2.5, fee: 0 },
    { account_id: 1, asset_id: 7, type: 'dividend', date: '2026-08-13', amount: 2.5, fee: 0 }
  ]
  const record = dividendRecord({ assetId: 7, transactions, events: EVENTS, earnings: ['2026-12-01', '2027-01-29'], dismissed: new Set(['1:7:2026-11-10']), today: '2026-12-08' })
  assert.deepEqual(record.past.map((entry) => [entry.exDate, entry.status]), [
    ['2026-12-01', 'coming'], ['2026-11-10', 'dismissed'], ['2026-08-10', 'recorded'], ['2026-05-11', 'owed'], ['2026-02-09', 'recorded'], ['2025-11-10', 'not-held']
  ])
  const owed = record.past.find((entry) => entry.status === 'owed').owed[0]
  assert.deepEqual([owed.accountId, owed.units, owed.amount], [1, 10, 2.5])
  assert.deepEqual(record.years.map((y) => [y.year, Math.round(y.perUnit * 100) / 100, y.payments, y.partial]), [[2026, 1.25, 5, true], [2025, 0.24, 1, false]])
  assert.equal(record.perYear, 4)
  assert.ok(record.coming.length >= 3 && record.coming.every((entry) => entry.exDate > '2026-12-08' && entry.estimated))
  assert.deepEqual(record.earnings, ['2027-01-29'])
})

test('a dividend stored twice a day apart is one payment, and recording it settles it', () => {
  const events = [ev('2026-03-20', '2026-03-27'), ev('2026-06-18', '2026-06-26', 0.37647), ev('2026-06-19', null, 0.37647), ev('2026-09-18', '2026-09-25')]
  assert.deepEqual(mergeEchoes(events).map((event) => event.exDate), ['2026-03-20', '2026-06-18', '2026-09-18'])
  assert.deepEqual(mergeEchoes([ev('2026-06-18', null), ev('2026-06-19', '2026-06-26')]).map((event) => event.exDate), ['2026-06-19'])
  assert.equal(mergeEchoes([ev('2026-06-18', '2026-06-26'), ev('2026-06-19', '2026-06-26', 1.5)]).length, 2)
  const transactions = [
    { account_id: 1, asset_id: 7, type: 'buy', date: '2026-06-15', quantity: 30 },
    { account_id: 1, asset_id: 7, type: 'dividend', date: '2026-06-26', amount: 11.29, fee: 0 }
  ]
  const record = dividendRecord({ assetId: 7, transactions, events: mergeEchoes(events), earnings: [], dismissed: new Set(), today: '2026-07-01' })
  assert.deepEqual(record.past.map((entry) => [entry.exDate, entry.status]), [['2026-06-18', 'recorded'], ['2026-03-20', 'not-held']])
})

test('the record is served for a watched asset too, and 404 for none', () => {
  const providers = fakeProviders({ closes: { AAPL: [{ date: '2026-12-08', close: 200 }] }, events: { AAPL: { dividends: EVENTS.slice(0, 5).map(({ source, ...rest }) => rest), earnings: [] } } })
  return withApp({ providers }, async ({ ok, api, server }) => {
    const aapl = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'AAPL' })).asset
    await ok('PATCH', `/api/assets/${aapl.id}`, { watched: true })
    await server.refreshMarketData()
    const record = await ok('GET', `/api/income/assets/${aapl.id}`)
    assert.equal(record.symbol, 'AAPL')
    assert.equal(record.past.length, 5)
    assert.ok(record.past.every((entry) => entry.status === 'not-held'))
    assert.equal(record.perYear, 4)
    assert.equal((await api('GET', '/api/income/assets/999')).status, 404)
  })
})
