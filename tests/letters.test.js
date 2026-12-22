import assert from 'node:assert/strict'
import test from 'node:test'

import { letterSpan, letterYear } from '../src/server/adviser/letter-facts.js'
import { readLetter } from '../src/server/adviser/letter-prompt.js'
import { fakeProviders, withApp } from './helpers/app.js'

const AI = { AI_ENABLED: 'true', AI_API_KEY: 'xai-test-key-123456', AI_TEXT_MODEL: 'grok-test' }
const stream = (text) => new Response(`data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\ndata: [DONE]\n\n`, { status: 200 })
const BODY = `Dear partner,\n\n## A quiet year\n\n${'Your businesses earned more than the year before. '.repeat(12)}`
const LETTER = `${BODY}\n\nOmaha`

async function until(check) {
  const end = Date.now() + 5000
  for (;;) {
    const value = await check()
    if (value) return value
    if (Date.now() > end) throw new Error('waited too long')
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
}

const providers = () => fakeProviders({
  closes: {
    AAPL: [{ date: '2025-12-30', close: 100 }, { date: '2026-06-01', close: 120 }, { date: '2026-12-08', close: 150 }],
    'MFC.TO': [{ date: '2026-11-02', close: 40 }, { date: '2026-12-08', close: 30 }]
  }
})

// Two stocks: one held since 2025, one bought in 2026 for less than it cost.
async function seed({ ok, server }) {
  await ok('PATCH', '/api/profile', { baseCurrency: 'USD', adviser: true, goals: 'Own good businesses for decades' })
  const account = (await ok('POST', '/api/accounts', { name: 'Broker', currency: 'USD', trackCash: false })).account
  const add = async (providerId) => (await ok('POST', '/api/assets', { provider: 'yahoo', providerId })).asset
  const aapl = await add('AAPL')
  await ok('POST', '/api/transactions', { accountId: account.id, assetId: aapl.id, type: 'buy', date: '2025-12-30', quantity: 71.25, price: 100, note: 'secret 98765' })
  await ok('POST', '/api/transactions', { accountId: account.id, assetId: aapl.id, type: 'dividend', date: '2026-06-02', amount: 33.33 })
  await ok('PATCH', `/api/assets/${aapl.id}`, { thesis: 'People will not give up their phone.', valueEstimate: 160 })
  await server.refreshMarketData()
  return { account, aapl }
}

const read = async (ok, year = 2026) => ok('GET', `/api/adviser/letters/${year}`)
const written = (ok) => until(async () => { const now = await read(ok); return now.writing ? null : now })

test('the year a letter is for', () => {
  assert.equal(letterYear('2026-12-01', '2024-03-01'), 2026)
  assert.equal(letterYear('2026-11-30', '2024-03-01'), 2025)
  assert.equal(letterYear('2027-01-02', '2024-03-01'), 2026)
  assert.equal(letterYear('2026-05-01', '2026-02-01'), null)
  assert.equal(letterYear('2026-12-05', null), null)
  assert.deepEqual(letterSpan(2026, '2026-12-31'), { from: '2026-01-01', to: '2026-12-31', complete: false })
  assert.deepEqual(letterSpan(2026, '2027-01-01'), { from: '2026-01-01', to: '2026-12-31', complete: true })
})

test('a letter is whole only with its signature', () => {
  assert.equal(readLetter(LETTER), BODY.trim())
  assert.equal(readLetter(LETTER.replace('Omaha', '**Omaha**')), BODY.trim())
  assert.equal(readLetter(BODY), null)
  assert.equal(readLetter('Too short.\n\nOmaha'), null)
})

test('a letter is written from the year without amounts, kept, replaced and deleted', () => {
  const sent = []
  let answer = LETTER
  return withApp({ providers: providers(), env: AI, aiFetch: async (url, init) => { sent.push(JSON.parse(init.body)); return stream(answer) } }, async (app) => {
    const { ok, api } = app
    const { aapl } = await seed(app)
    const decision = (await ok('POST', '/api/decisions', { assetId: aapl.id, choice: 'pass', reason: 'Too dear for me now', quantity: 43 })).decision
    assert.equal(decision.choice, 'pass')
    const before = await ok('GET', '/api/adviser/letters')
    assert.deepEqual([before.due, before.writable, before.ready, before.letters], [2026, 2026, true, []])
    const basis = (await read(ok)).basis
    assert.deepEqual([basis.holdings, basis.withoutReason, basis.withoutValue, basis.decisions], [1, [], [], 1])

    assert.equal((await api('POST', '/api/adviser/letters/2026', { note: 'I sold nothing and am proud of it.' })).status, 202)
    const { letter } = await written(ok)
    assert.equal(letter.content, BODY.trim())
    assert.equal(letter.note, 'I sold nothing and am proud of it.')
    assert.deepEqual([letter.writtenOn, letter.through, letter.complete], ['2026-12-08', '2026-12-08', false])
    assert.ok(Math.abs(letter.record.portfolio - 0.5) < 0.01, String(letter.record.portfolio))

    assert.equal(sent.length, 1)
    assert.equal(sent[0].tools, undefined)
    const [system, user] = sent[0].messages
    assert.match(system.content, /Own good businesses for decades/)
    const facts = JSON.parse(user.content.slice(user.content.indexOf('{')))
    assert.equal(facts.yearComplete, false)
    assert.equal(facts.ownersNoteOnTheYear, 'I sold nothing and am proud of it.')
    const [held] = facts.holdings
    assert.deepEqual([held.symbol, held.inTheYear.heldAtStart, held.inTheYear.endWeight, held.inTheYear.priceChange], ['AAPL', true, 1, 0.5])
    assert.equal(held.thesis, 'People will not give up their phone.')
    assert.deepEqual([facts.decisions[0].choice, facts.decisions[0].reason, facts.decisions[0].priceThatDay], ['not now', 'Too dear for me now', 150])
    const text = JSON.stringify(sent)
    for (const secret of ['71.25', '98765', '33.33', '10687', '7125', '"units"', '"totals"', '43']) assert.ok(!text.includes(secret), `${secret} was sent`)

    // One that fails keeps the letter there is, and says why.
    answer = 'Dear partner, it was a'
    assert.equal((await api('POST', '/api/adviser/letters/2026', {})).status, 202)
    const cut = await written(ok)
    assert.match(cut.failed, /cut off/)
    assert.equal(cut.letter.content, BODY.trim())
    answer = LETTER.replace('quiet', 'busy')
    await ok('POST', '/api/adviser/letters/2026', {})
    const again = await written(ok)
    assert.match(again.letter.content, /A busy year/)
    assert.deepEqual([again.letter.note, again.failed], [null, null])
    assert.equal((await ok('GET', '/api/adviser/letters')).due, null)

    // Read with Omaha off, but not written.
    await ok('PATCH', '/api/profile', { adviser: false })
    assert.equal((await read(ok)).ready, false)
    assert.equal((await api('POST', '/api/adviser/letters/2026', {})).status, 409)
    assert.equal((await api('DELETE', '/api/adviser/letters/2026')).status, 204)
    assert.equal((await api('DELETE', '/api/adviser/letters/2026')).status, 404)
  })
})

test('only the year in turn, a short note, and one at a time; Stop keeps nothing', () => {
  let aborted = false
  const aiFetch = (url, init) => new Promise((resolve, reject) => {
    init.signal.addEventListener('abort', () => { aborted = true; reject(new DOMException('Aborted', 'AbortError')) })
  })
  return withApp({ providers: providers(), env: AI, aiFetch }, async (app) => {
    const { ok, api } = app
    await seed(app)
    assert.equal((await api('POST', '/api/adviser/letters/2025', {})).status, 400)
    assert.equal((await api('GET', '/api/adviser/letters/2025')).status, 404)
    assert.equal((await api('POST', '/api/adviser/letters/2026', { note: 'x'.repeat(2001) })).status, 400)
    assert.equal((await api('POST', '/api/adviser/letters/2026', { note: 7 })).status, 400)
    assert.equal((await api('DELETE', '/api/adviser/letters/2026/writing')).status, 404)
    assert.equal((await api('POST', '/api/adviser/letters/2026', {})).status, 202)
    assert.equal((await ok('GET', '/api/adviser/letters')).writing.year, 2026)
    assert.equal((await api('POST', '/api/adviser/letters/2026', {})).status, 409)
    assert.equal((await api('DELETE', '/api/adviser/letters/2026/writing')).status, 204)
    await until(() => aborted)
    const after = await read(ok)
    assert.deepEqual([after.letter, after.writing, after.failed], [null, null, null])
  })
})

test('a letter written with amounts is not sent back while they are off; a read key only reads', () => {
  const sent = []
  return withApp({ providers: providers(), env: AI, aiFetch: async (url, init) => { sent.push(init.body); return stream(LETTER) } }, async (app) => {
    const { ok, db, base } = app
    await seed(app)
    const put = (amounts) => db.prepare("INSERT OR REPLACE INTO yearly_letters (year, content, note, written_on, through, amounts, record) VALUES (2025, 'You had 7125.00 USD in it.', NULL, '2026-01-05', '2025-12-31', ?, '{}')").run(amounts)
    put(1)
    await ok('POST', '/api/adviser/letters/2026', {})
    await written(ok)
    assert.ok(!sent[0].includes('7125.00'))
    await ok('PATCH', '/api/profile', { adviserAmounts: true })
    await ok('POST', '/api/adviser/letters/2026', {})
    await written(ok)
    for (const shown of ['7125.00', '71.25']) assert.ok(sent[1].includes(shown), shown)
    await ok('PATCH', '/api/profile', { adviserAmounts: false })
    put(0)
    await ok('POST', '/api/adviser/letters/2026', {})
    await written(ok)
    assert.ok(sent[2].includes('7125.00'))

    const { key, apiKey } = await ok('POST', '/api/api-keys', { name: 'Reader', scope: 'read' })
    const token = key ?? apiKey?.key
    const as = (method, path) => fetch(`${base}${path}`, { method, headers: { authorization: `Bearer ${typeof token === 'string' ? token : token?.key}` } }).then((response) => response.status)
    assert.equal(await as('GET', '/api/adviser/letters/2025'), 200)
    assert.equal(await as('DELETE', '/api/adviser/letters/2025'), 403)
  })
})
