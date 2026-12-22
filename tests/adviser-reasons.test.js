import assert from 'node:assert/strict'
import test from 'node:test'

import { saysDraft } from '../src/server/adviser/service.js'
import { fakeProviders, withApp } from './helpers/app.js'

const AI = { AI_ENABLED: 'true', AI_API_KEY: 'xai-test-key-123456', AI_TEXT_MODEL: 'grok-test' }
const stream = (...deltas) => new Response(deltas.map((delta) => `data: ${JSON.stringify({ choices: [{ delta }] })}\n\n`).join('') + 'data: [DONE]\n\n', { status: 200 })
const propose = (args) => stream({ tool_calls: [{ index: 0, id: 'c0', function: { name: 'propose_reason', arguments: JSON.stringify(args) } }] })

test('a drafted reason waits in its conversation, and nothing is saved until the owner does', async () => {
  const sent = []
  const drafts = [{ symbol: 'VWCE.DE', text: ' It owns every large business.\nI would sell if the fee doubled. ' }, { symbol: 'VWCE.DE', text: 'Shorter.' }, { symbol: 'NOPE', text: 'x' }, { symbol: 'VWCE.DE', text: 'x'.repeat(2001) }]
  const aiFetch = async (url, init) => {
    sent.push(JSON.parse(init.body))
    return sent.at(-1).messages.at(-1).role === 'tool' ? stream({ content: 'It waits below.' }) : propose(drafts.shift())
  }
  await withApp({ providers: fakeProviders(), env: AI, aiFetch }, async ({ ok, base }) => {
    await ok('PATCH', '/api/profile', { adviser: true })
    const { asset } = await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'VWCE.DE' })
    const { id } = (await ok('POST', '/api/adviser/conversations', { focus: { kind: 'asset', id: asset.id } })).conversation
    const ask = async () => (await fetch(`${base}/api/adviser/conversations/${id}/messages`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"content":"Write it down."}' })).text()
    const waiting = async () => (await ok('GET', `/api/adviser/conversations/${id}`)).conversation.reasons

    assert.match(await ask(), /event: reason\ndata: .*every large business/)
    assert.ok(sent[0].tools.some((entry) => entry.function.name === 'propose_reason'))
    assert.deepEqual(await waiting(), [{ assetId: asset.id, symbol: 'VWCE.DE', text: 'It owns every large business.\nI would sell if the fee doubled.', replaces: false }])
    assert.equal((await ok('GET', `/api/assets/${asset.id}`)).asset.thesis, null)
    // It is no note about the owner.
    assert.deepEqual((await ok('GET', '/api/profile')).profile.proposals, [])

    // A newer draft takes its place; saving is the owner's own change.
    await ok('PATCH', `/api/assets/${asset.id}`, { thesis: 'Mine.' })
    await ask()
    assert.deepEqual(await waiting(), [{ assetId: asset.id, symbol: 'VWCE.DE', text: 'Shorter.', replaces: true }])

    // An unknown asset and one too long are said to the model, not kept.
    await ask()
    assert.match(sent.at(-1).messages.at(-1).content, /NOPE is not in Wealthai/)
    await ask()
    assert.match(sent.at(-1).messages.at(-1).content, /at most 2000 characters/)
    assert.equal((await waiting())[0].text, 'Shorter.')

    const dismiss = () => fetch(`${base}/api/profile/reasons/${asset.id}`, { method: 'DELETE' })
    assert.equal((await dismiss()).status, 204)
    assert.deepEqual(await waiting(), [])
    assert.equal((await dismiss()).status, 404)
    assert.equal((await ok('GET', `/api/assets/${asset.id}`)).asset.thesis, 'Mine.')
  })
})

test('what says a draft waits, and what only sounds like it', () => {
  for (const text of ['It waits below for you to edit and save.', 'Your draft is below for you to edit and save.', 'I have put your reason below for you to edit and save.', 'I have enough to draft the reason from what you said.']) assert.ok(saysDraft(text), text)
  for (const text of ['What would make you sell it?', 'It trades below your value, so save some cash.', 'The price is below what I would pay. The reason you wrote still holds.']) assert.ok(!saysDraft(text), text)
})

test('an answer that says a draft waits without making one is made to make it', async () => {
  const sent = []
  let obeys = true
  const aiFetch = async (url, init) => {
    const body = JSON.parse(init.body)
    sent.push(body)
    if (!body.tool_choice) return stream({ content: 'Your draft is below for you to edit and save.' })
    return obeys ? propose({ symbol: 'VWCE.DE', text: 'It owns every large business.' }) : stream({ content: 'Sorry.' })
  }
  await withApp({ providers: fakeProviders(), env: AI, aiFetch }, async ({ ok, base }) => {
    await ok('PATCH', '/api/profile', { adviser: true })
    const { asset } = await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'VWCE.DE' })
    const { id } = (await ok('POST', '/api/adviser/conversations', { focus: { kind: 'asset', id: asset.id } })).conversation
    const ask = async () => (await fetch(`${base}/api/adviser/conversations/${id}/messages`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"content":"Write it down."}' })).text()
    const answer = await ask()
    assert.match(answer, /event: reason\ndata: .*every large business[\s\S]*event: done/)
    assert.equal(sent.length, 2)
    assert.deepEqual(sent[1].tool_choice, { type: 'function', function: { name: 'propose_reason' } })
    assert.equal((await ok('GET', `/api/adviser/conversations/${id}`)).conversation.reasons.length, 1)
    // Still no draft: said as a failure, never as an answer that is not true.
    obeys = false
    assert.match(await ask(), /event: error\ndata: .*could not make the draft/)
    assert.equal((await ok('GET', `/api/adviser/conversations/${id}`)).conversation.messageList.length, 2)
  })
})
