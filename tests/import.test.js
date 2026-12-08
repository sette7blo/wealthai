import assert from 'node:assert/strict'
import test from 'node:test'

import { withApp } from './helpers/app.js'

const CSV = [
  'Date,Type,Symbol,Quantity,Price,Fee,Total,Currency,Note',
  '2026-01-02,Buy,AAPL,2,100,1,,,first',
  '02/02/2026,Market Sell,AAPL,1,,0.5,150,,',
  '2026-03-01,Dividend,AAPL,,,0.1,1.00,USD,',
  '2026-03-05,Deposit,,,,,1000,EUR,',
  '2026-03-06,Buy,NOPE,1,1,,,,'
].join('\n')

async function setup(ok) {
  const account = (await ok('POST', '/api/accounts', { name: 'Broker', currency: 'EUR' })).account
  await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'AAPL' })
  return account
}

test('a preview reads every line and names what is wrong', () => withApp(async ({ ok }) => {
  const account = await setup(ok)
  const { preview } = await ok('POST', '/api/transactions/import/preview', { accountId: account.id, csv: CSV })
  assert.equal(preview.errors, 1)
  assert.equal(preview.ready, 4)
  assert.match(preview.rows[4].error, /Unknown asset "NOPE"/)
  const sell = preview.rows[1].transaction
  assert.deepEqual({ type: sell.type, date: sell.date, price: sell.price, fee: sell.fee }, { type: 'sell', date: '2026-02-02', price: 150, fee: 0.5 })
  assert.equal(preview.rows[2].transaction.amount, 1)
  assert.equal(preview.rows[3].transaction.assetId, null)
  assert.deepEqual(preview.ignoredColumns, [])
  // Nothing is saved by a preview.
  assert.deepEqual((await ok('GET', '/api/transactions')).transactions, [])
}))

test('an import with errors adds nothing; a clean one adds once', () => withApp(async ({ ok, api }) => {
  const account = await setup(ok)
  const refused = await api('POST', '/api/transactions/import', { accountId: account.id, csv: CSV })
  assert.equal(refused.status, 400)
  assert.equal(refused.json.preview.errors, 1)
  assert.deepEqual((await ok('GET', '/api/transactions')).transactions, [])

  const clean = CSV.split('\n').slice(0, 5).join('\n')
  assert.deepEqual(await ok('POST', '/api/transactions/import', { accountId: account.id, csv: clean }), { added: 4, duplicates: 0 })
  assert.deepEqual(await ok('POST', '/api/transactions/import', { accountId: account.id, csv: clean }), { added: 0, duplicates: 4 })
  const listed = (await ok('GET', '/api/transactions')).transactions
  assert.equal(listed.length, 4)
  assert.ok(listed.every((t) => t.imported))
}))

test('an import may not sell more than the account holds', () => withApp(async ({ ok }) => {
  const account = await setup(ok)
  const csv = 'date;type;symbol;quantity;price\n2026-01-02;buy;AAPL;1;100\n2026-01-03;sell;AAPL;1,5;100\n'
  const { preview } = await ok('POST', '/api/transactions/import/preview', { accountId: account.id, csv })
  assert.equal(preview.errors, 1)
  assert.match(preview.rows[1].error, /Sells more than the account held/)
}))

test('the file must have a header and a known account', () => withApp(async ({ ok, api }) => {
  const account = await setup(ok)
  assert.equal((await api('POST', '/api/transactions/import/preview', { accountId: account.id, csv: 'a,b\n1,2' })).status, 400)
  assert.equal((await api('POST', '/api/transactions/import/preview', { accountId: 99, csv: CSV })).status, 400)
  assert.equal((await api('POST', '/api/transactions/import/preview', { accountId: account.id, csv: '' })).status, 400)
}))
