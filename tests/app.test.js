import assert from 'node:assert/strict'
import test from 'node:test'

import { withApp } from './helpers/app.js'

test('version, capabilities and unknown routes', () => withApp({ env: { WEALTHAI_VERSION: '1.2.3' } }, async ({ ok, api }) => {
  assert.deepEqual(await ok('GET', '/api/version'), { version: '1.2.3' })
  assert.deepEqual(await ok('GET', '/api/capabilities'), { marketData: true, adviser: false })
  assert.equal((await api('GET', '/api/nothing')).status, 404)
  assert.equal((await api('PUT', '/api/accounts')).status, 405)
}))

test('a cross-site browser write is refused', () => withApp(async ({ api }) => {
  const result = await api('POST', '/api/accounts', { name: 'X', currency: 'EUR' }, { 'sec-fetch-site': 'cross-site' })
  assert.equal(result.status, 403)
}))

test('a read key can look but not change anything', () => withApp(async ({ ok, api }) => {
  const { key } = await ok('POST', '/api/api-keys', { name: 'agent', scope: 'read' })
  const auth = { authorization: `Bearer ${key}` }
  assert.equal((await api('GET', '/api/portfolio/summary', undefined, auth)).status, 200)
  assert.equal((await api('GET', '/api/backup', undefined, auth)).status, 403)
  const write = await api('POST', '/api/accounts', { name: 'X', currency: 'EUR' }, auth)
  assert.equal(write.status, 403)
  assert.match(write.json.error, /can only read/)
  assert.equal((await api('POST', '/api/api-keys', { name: 'x', scope: 'owner' })).status, 400)
  const { key: admin } = await ok('POST', '/api/api-keys', { name: 'script' })
  assert.equal((await api('POST', '/api/accounts', { name: 'X', currency: 'EUR' }, { authorization: `Bearer ${admin}` })).status, 201)
  assert.equal((await api('GET', '/api/accounts', undefined, { authorization: 'Bearer wealthai_wrong' })).status, 401)
}))

test('a backup restores the portfolio it was taken from', () => withApp(async ({ ok, api, base }) => {
  await ok('POST', '/api/accounts', { name: 'Kept', currency: 'EUR' })
  const archive = Buffer.from(await (await fetch(`${base}/api/backup`)).arrayBuffer())
  await ok('POST', '/api/accounts', { name: 'Later', currency: 'EUR' })
  const response = await fetch(`${base}/api/backup/restore`, { method: 'POST', headers: { 'content-type': 'application/vnd.wealthai.backup', 'x-wealthai-restore-confirm': 'replace' }, body: archive })
  assert.equal(response.status, 200)
  assert.deepEqual((await ok('GET', '/api/accounts')).accounts.map((account) => account.name), ['Kept'])
  assert.equal((await api('POST', '/api/backup/restore', {})).status, 415)
}))
