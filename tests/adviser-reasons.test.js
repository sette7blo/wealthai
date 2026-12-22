import assert from 'node:assert/strict'
import test from 'node:test'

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
