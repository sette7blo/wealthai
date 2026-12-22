import assert from 'node:assert/strict'
import test from 'node:test'

import { createAiClient } from '../src/server/ai/client.js'
import { createTally, readUsage } from '../src/server/ai/usage.js'
import { fakeProviders, withApp } from './helpers/app.js'

const AI = { AI_ENABLED: 'true', AI_API_KEY: 'xai-test-key-123456', AI_TEXT_MODEL: 'grok-test' }
const event = (data) => `data: ${JSON.stringify(data)}\n\n`
const stream = (deltas, usage) => new Response(deltas.map((delta) => event({ choices: [{ delta }] })).join('') + (usage ? event({ choices: [], usage }) : '') + 'data: [DONE]\n\n', { status: 200 })
const chat = (input, output, dollars) => ({ prompt_tokens: input, completion_tokens: output, total_tokens: input + output, prompt_tokens_details: { cached_tokens: 10 }, ...(dollars === undefined ? {} : { cost_in_usd_ticks: dollars * 1e10 }) })

test('usage is read as each API writes it, thinking counted once', () => {
  assert.deepEqual(readUsage({ prompt_tokens: 32, completion_tokens: 9, total_tokens: 135, cost_in_usd_ticks: 25760000 }), { input: 32, cached: 0, output: 103, costUsd: 0.002576 })
  assert.deepEqual(readUsage({ input_tokens: 1270, output_tokens: 294, total_tokens: 1564, input_tokens_details: { cached_tokens: 5 } }), { input: 1270, cached: 5, output: 294, costUsd: null })
  assert.equal(readUsage(null), null)
  assert.equal(readUsage({ prompt_tokens: 'many' }), null)
})

test('an answer adds up; what is not known is said, never free', () => {
  const usage = (costUsd) => ({ input: 100, cached: 0, output: 10, costUsd })
  const all = createTally()
  assert.equal(all.result(), null)
  all.add({ purpose: 'answer', usage: usage(0.1) })
  all.add({ purpose: 'search', usage: usage(0.2) })
  assert.deepEqual({ ...all.result(), costUsd: Math.round(all.result().costUsd * 100) }, { requests: 2, searches: 1, input: 200, output: 20, costUsd: 30, complete: true })
  all.add({ purpose: 'search', usage: null })
  assert.equal(all.result().complete, false)
  // A provider without costs gives complete token counts.
  const plain = createTally()
  plain.add({ purpose: 'answer', usage: usage(null) })
  assert.deepEqual([plain.result().costUsd, plain.result().complete], [null, true])
})

test('stream_options goes only to providers that take it', async () => {
  for (const [baseUrl, sent] of [['https://api.x.ai/v1', true], ['https://api.openai.com/v1', true], ['http://localhost:11434/v1', false], ['https://api.x.ai.example/v1', false]]) {
    let body
    await createAiClient({ baseUrl, fetch: async (url, init) => { body = JSON.parse(init.body); return stream([{ content: 'ok' }]) } }).streamChat({ model: 'm', messages: [] })
    assert.equal(Boolean(body.stream_options), sent, baseUrl)
  }
})

test('each answer keeps what it cost, and the month adds up by purpose', () => {
  let round = 0
  const aiFetch = async (url) => {
    if (url.endsWith('/responses')) return Response.json({ output: [{ type: 'message', content: [{ type: 'output_text', text: '{"findings":[]}' }] }], usage: { input_tokens: 5000, output_tokens: 500, total_tokens: 5500, cost_in_usd_ticks: 0.05 * 1e10 } })
    round += 1
    if (round === 1) return stream([{ tool_calls: [{ index: 0, id: 'c0', function: { name: 'search_web', arguments: '{"query":"news"}' } }] }], chat(1000, 100, 0.01))
    if (round === 2) return stream([{ content: 'Nothing new.' }], chat(2000, 200, 0.02))
    return new Response(new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode(event({ choices: [{ delta: { content: 'I was' } }] }))); controller.error(new Error('gone')) } }), { status: 200 })
  }
  return withApp({ providers: fakeProviders(), env: AI, aiFetch }, async ({ ok, base }) => {
    await ok('PATCH', '/api/profile', { adviser: true })
    assert.deepEqual((await ok('GET', '/api/ai/usage')).since, null)
    const { id } = (await ok('POST', '/api/adviser/conversations', {})).conversation
    const ask = (content) => fetch(`${base}/api/adviser/conversations/${id}/messages`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ content }) }).then((response) => response.text())
    await ask('Any news?')
    const [question, answer] = (await ok('GET', `/api/adviser/conversations/${id}`)).conversation.messageList
    assert.equal(question.usage, null)
    assert.ok(Math.abs(answer.usage.costUsd - 0.08) < 1e-9)
    assert.deepEqual([answer.usage.requests, answer.usage.searches, answer.usage.input, answer.usage.output, answer.usage.complete], [3, 1, 8000, 800, true])
    // One cut off midway is counted, as not known.
    assert.match(await ask('And now?'), /cut off/)
    const { since, current, previous } = await ok('GET', '/api/ai/usage')
    assert.deepEqual([since, current.month, current.requests, current.unknown, previous.month, previous.requests], ['2026-12-08', '2026-12', 4, 1, '2026-11', 0])
    assert.ok(Math.abs(current.costUsd - 0.08) < 1e-9)
    assert.deepEqual(current.purposes.map((row) => [row.purpose, row.requests]), [['search', 1], ['answer', 3]])
  })
})
