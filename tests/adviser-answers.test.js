import assert from 'node:assert/strict'
import test from 'node:test'

import { createConversationRepository } from '../src/server/db/repositories/conversations.js'
import { fakeProviders, withApp } from './helpers/app.js'

const AI = { AI_ENABLED: 'true', AI_API_KEY: 'xai-test-key-123456', AI_TEXT_MODEL: 'grok-test' }

const stream = (...deltas) => new Response(deltas.map((delta) => `data: ${JSON.stringify({ choices: [{ delta }] })}\n\n`).join('') + 'data: [DONE]\n\n', { status: 200 })

// Opens with a line and a tool call, then waits for release() to finish.
// Like fetch, a waiting call rejects when its signal aborts.
function slowAi() {
  let release
  const gate = new Promise((resolve) => { release = resolve })
  const state = { calls: 0, aborted: false, release }
  state.fetch = async (url, init) => {
    state.calls += 1
    if (state.calls === 1) return stream({ content: 'Let me look.' }, { tool_calls: [{ index: 0, id: 'c0', function: { name: 'assets', arguments: '{}' } }] })
    await Promise.race([gate, new Promise((resolve, reject) => {
      init.signal.addEventListener('abort', () => { state.aborted = true; reject(new DOMException('Aborted', 'AbortError')) })
    })])
    return stream({ content: 'All is well.' })
  }
  return state
}

async function until(check) {
  const end = Date.now() + 5000
  for (;;) {
    const value = await check()
    if (value) return value
    if (Date.now() > end) throw new Error('waited too long')
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
}

const post = (base, id, content, signal) => fetch(`${base}/api/adviser/conversations/${id}/messages`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ content }), signal })

// Runs with a question asked and its answer waiting on the provider.
function whileAnswering(run) {
  const ai = slowAi()
  return withApp({ providers: fakeProviders(), env: AI, aiFetch: ai.fetch }, async (app) => {
    await app.ok('PATCH', '/api/profile', { adviser: true })
    const { id } = (await app.ok('POST', '/api/adviser/conversations', {})).conversation
    const page = new AbortController()
    const response = await post(app.base, id, 'How am I doing?', page.signal)
    await until(() => ai.calls === 2)
    const read = async () => (await app.ok('GET', `/api/adviser/conversations/${id}`)).conversation
    await run({ ...app, ai, id, page, response, read })
  })
}

test('an answer is finished and kept after the page closes', () => whileAnswering(async ({ ok, ai, page, response, read }) => {
  page.abort()
  await response.text().catch(() => {})
  await new Promise((resolve) => setTimeout(resolve, 50))
  const meanwhile = await read()
  assert.equal(meanwhile.answering, true)
  assert.equal(meanwhile.progress.text, 'Let me look.')
  assert.equal(meanwhile.progress.tool, 'assets')
  assert.ok(meanwhile.progress.elapsedMs >= 0)
  const [listed] = (await ok('GET', '/api/adviser/conversations')).conversations
  assert.deepEqual([listed.answering, listed.title], [true, 'How am I doing?'])

  ai.release()
  const done = await until(async () => { const now = await read(); return now.answering ? null : now })
  assert.equal(done.progress, null)
  assert.deepEqual(done.messageList.map((m) => m.content), ['How am I doing?', 'Let me look.\n\nAll is well.'])
  assert.equal(ai.aborted, false)
}))

test('one answer at a time, and Stop ends it and keeps nothing', () => whileAnswering(async ({ api, base, ai, id, response }) => {
  assert.equal((await post(base, id, 'And now?')).status, 409)
  assert.equal((await fetch(`${base}/api/adviser/conversations/${id}/answer`, { method: 'DELETE' })).status, 204)
  assert.match(await response.text(), /event: error\ndata: .*stopped/)
  assert.equal(ai.aborted, true)
  assert.equal((await api('GET', `/api/adviser/conversations/${id}`)).status, 404)
  assert.equal((await fetch(`${base}/api/adviser/conversations/${id}/answer`, { method: 'DELETE' })).status, 404)
}))

test('deleting the conversation stops its answer', () => whileAnswering(async ({ ok, base, ai, id, response }) => {
  assert.equal((await fetch(`${base}/api/adviser/conversations/${id}`, { method: 'DELETE' })).status, 204)
  assert.match(await response.text(), /event: error/)
  assert.equal(ai.aborted, true)
  assert.deepEqual((await ok('GET', '/api/adviser/conversations')).conversations, [])
}))

test('nothing more is sent once Omaha is turned off', async () => {
  let calls = 0
  let turnOff
  const aiFetch = async () => {
    calls += 1
    await turnOff()
    return stream({ tool_calls: [{ index: 0, id: 'c0', function: { name: 'assets', arguments: '{}' } }] })
  }
  await withApp({ providers: fakeProviders(), env: AI, aiFetch }, async ({ ok, base }) => {
    await ok('PATCH', '/api/profile', { adviser: true })
    turnOff = () => ok('PATCH', '/api/profile', { adviser: false })
    const { id } = (await ok('POST', '/api/adviser/conversations', {})).conversation
    assert.match(await (await post(base, id, 'Hello')).text(), /Omaha is off/)
    assert.equal(calls, 1)
  })
})

test('a question a restart left unanswered is cleared, answered ones stay', () => withApp({ providers: fakeProviders() }, async ({ db }) => {
  const repository = createConversationRepository(db)
  const create = () => Number(repository.create({ title: 'T', focusKind: 'portfolio', focusId: null }).id)
  const [answered, half, fresh] = [create(), create(), create()]
  for (const id of [answered, half]) {
    repository.addMessage(id, 'user', 'Q')
    repository.addMessage(id, 'assistant', 'A')
  }
  repository.addMessage(half, 'user', 'Q2')
  repository.addMessage(fresh, 'user', 'Q')
  repository.removeUnanswered()
  assert.deepEqual([answered, half].map((id) => repository.messages(id).map((m) => m.content)), [['Q', 'A'], ['Q', 'A']])
  assert.equal(repository.get(fresh), null)
}))
