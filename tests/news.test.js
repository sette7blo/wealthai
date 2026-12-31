import assert from 'node:assert/strict'
import test from 'node:test'

import { dueAt, nextStock } from '../src/server/adviser/news.js'
import { fakeProviders, withApp } from './helpers/app.js'

const AI = { AI_ENABLED: 'true', AI_API_KEY: 'xai-test-key-123456', AI_TEXT_MODEL: 'grok-test' }
const DAY = 86_400_000
const night = (day, hour = 2) => new Date(2026, 11, day, hour, 15)

const searchAnswer = () => new Response(JSON.stringify({
  usage: { input_tokens: 1000, output_tokens: 100, total_tokens: 1100, cost_in_usd_ticks: 2e8 },
  output: [
    { type: 'web_search_call', action: { sources: [{ url: 'https://wire.example/a' }] } },
    { type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ findings: [{ fact: 'Sales rose 4%.', url: 'https://wire.example/a', title: 'Results', published: '2026-12-01' }] }) }] }
  ]
}), { status: 200 })

async function seed(ok) {
  const account = (await ok('POST', '/api/accounts', { name: 'Broker', currency: 'CAD', trackCash: false })).account
  const assets = {}
  for (const [symbol, quantity] of [['AAPL', 137], ['TM', 5], ['MFC.TO', 7], ['VWCE.DE', 9]]) {
    assets[symbol] = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: symbol })).asset
    await ok('POST', '/api/transactions', { accountId: account.id, assetId: assets[symbol].id, type: 'buy', date: '2026-11-02', quantity, price: 91234, note: 'SECRET-NOTE' })
  }
  return assets
}

test('a stock is due after a week, or later each time its search fails', () => {
  const tried = night(1).toISOString()
  const after = (entry) => Math.round((dueAt(entry) - Date.parse(tried)) / DAY)
  assert.equal(dueAt(undefined), 0)
  assert.equal(after({ tried, failures: 0 }), 7)
  assert.deepEqual([1, 2, 3, 4, 9].map((failures) => after({ tried, failures })), [1, 2, 4, 7, 7])
})

test('the stock waiting longest comes first, then the largest, three a night', () => {
  const stocks = [{ id: 1, weight: 0.1 }, { id: 2, weight: 0.5 }, { id: 3, weight: 0.4 }]
  const now = night(20).getTime()
  const entry = (at) => ({ tried: at.toISOString(), failures: 0 })
  assert.equal(nextStock(stocks, {}, now).id, 2)
  assert.equal(nextStock(stocks, { 1: entry(night(10)), 2: entry(night(9)), 3: entry(night(15)) }, now).id, 2)
  assert.equal(nextStock(stocks, { 1: entry(night(15)), 2: entry(night(15)), 3: entry(night(15)) }, now), null)
  // Three tonight, sold since or not.
  assert.equal(nextStock(stocks, { 7: entry(night(20, 1)), 8: entry(night(20, 1)), 9: entry(night(20, 1)) }, now), null)
})

test('news is looked up only when asked for, at night, once a week, and nothing else is sent', async () => {
  const sent = []
  const chats = []
  let time = night(8)
  const aiFetch = async (url, init) => {
    if (url.endsWith('/responses')) { sent.push(JSON.parse(init.body)); return searchAnswer() }
    chats.push(JSON.parse(init.body))
    const delta = chats.length === 1 ? { tool_calls: [{ index: 0, id: 'c', function: { name: 'findings', arguments: '{"symbol":"AAPL"}' } }] } : { content: 'Fine.' }
    return new Response(`data: ${JSON.stringify({ choices: [{ delta }] })}\n\ndata: [DONE]\n\n`, { status: 200, headers: { 'content-type': 'text/event-stream' } })
  }
  await withApp({ providers: fakeProviders(), env: AI, aiFetch, now: () => time }, async ({ ok, api, base, server }) => {
    const assets = await seed(ok)
    assert.equal(await server.lookUpNews(), null)
    await ok('PATCH', '/api/profile', { adviser: true, rules: 'SECRET-RULE' })
    assert.equal(await server.lookUpNews(), null, 'off until turned on')
    assert.equal((await api('PATCH', '/api/profile', { adviserNews: 'yes' })).status, 400)
    await ok('PATCH', '/api/profile', { adviserNews: true })
    time = night(8, 14)
    assert.equal(await server.lookUpNews(), null, 'not by day')
    time = night(8)
    const status = await ok('GET', '/api/adviser/news')
    assert.deepEqual([status.available, status.stocks, status.last, status.failed], [true, 3, null, []])

    const looked = []
    for (let i = 0; i < 5; i++) looked.push((await server.lookUpNews())?.symbol ?? null)
    // The fund is left out.
    assert.deepEqual([...looked.slice(0, 3)].sort(), ['AAPL', 'MFC.TO', 'TM'])
    assert.deepEqual(looked.slice(3), [null, null])
    time = night(14)
    assert.equal(await server.lookUpNews(), null, 'not within the week')
    time = night(15, 3)
    assert.ok(await server.lookUpNews())
    assert.equal(sent.length, 4)
    const text = JSON.stringify(sent)
    assert.match(text, /Apple Inc\./)
    for (const secret of ['137', '91234', 'SECRET', 'Broker', 'AAPL']) assert.ok(!text.includes(secret), secret)

    const { findings } = await ok('GET', `/api/adviser/findings?assetId=${assets.AAPL.id}`)
    assert.deepEqual(findings.map((finding) => finding.fact), ['Sales rose 4%.'])
    const { current } = await ok('GET', '/api/ai/usage')
    assert.deepEqual(current.purposes.map((row) => [row.purpose, row.requests]), [['news', 4]])

    // Omaha knows when the news was looked up.
    const { conversation } = await ok('POST', '/api/adviser/conversations', {})
    const answer = await fetch(`${base}/api/adviser/conversations/${conversation.id}/messages`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"content":"Any news?"}' })
    await answer.text()
    assert.match(chats[1].messages.at(-1).content, /"newsCheckedOn":"2026-12-08"/)
    await ok('PATCH', '/api/profile', { adviser: false })
    time = night(25)
    assert.equal(await server.lookUpNews(), null, 'off with Omaha')
  })
})

test('a failed search waits, and says so', async () => {
  let time = night(8)
  let calls = 0
  let works = false
  const aiFetch = async () => { calls += 1; return works ? searchAnswer() : new Response('{}', { status: 429 }) }
  await withApp({ providers: fakeProviders(), env: AI, aiFetch, now: () => time }, async ({ ok, server }) => {
    await seed(ok)
    await ok('PATCH', '/api/profile', { adviser: true, adviserNews: true })
    for (let i = 0; i < 3; i++) await assert.rejects(server.lookUpNews(), /busy or out of credit/)
    assert.equal(await server.lookUpNews(), null)
    assert.equal(calls, 3)
    assert.equal((await ok('GET', '/api/adviser/news')).failed.length, 3)
    works = true
    time = night(9)
    assert.ok(await server.lookUpNews())
    const status = await ok('GET', '/api/adviser/news')
    assert.deepEqual([status.failed.length, status.last.date], [2, '2026-12-08'])
  })
})

test('it is not offered where the provider has no web search', () => withApp({ env: { ...AI, AI_BASE_URL: 'https://llm.example/v1' }, now: () => night(8), aiFetch: async () => { throw new Error('asked') } }, async ({ ok, server }) => {
  await seed(ok)
  await ok('PATCH', '/api/profile', { adviser: true, adviserNews: true })
  assert.equal((await ok('GET', '/api/adviser/news')).available, false)
  assert.equal(await server.lookUpNews(), null)
}))
