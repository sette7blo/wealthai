import assert from 'node:assert/strict'
import test from 'node:test'

import { TOOLS } from '../src/server/adviser/tools.js'
import { fakeProviders, withApp } from './helpers/app.js'

const AI = { AI_ENABLED: 'true', AI_API_KEY: 'xai-test-key-123456', AI_TEXT_MODEL: 'grok-test' }

// A provider answer as server-sent events, the way chat completions stream.
function stream(chunks) {
  const body = chunks.map((delta) => `data: ${JSON.stringify({ choices: [{ delta }] })}\n\n`).join('') + 'data: [DONE]\n\n'
  return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } })
}

const call = (index, name, args = {}) => ({ tool_calls: [{ index, id: `c${index}`, function: { name, arguments: JSON.stringify(args) } }] })

// Asks every tool once, then answers in two pieces. Records each request body.
function scriptedAi(requests, { status = 200 } = {}) {
  return async (url, init) => {
    requests.push({ url, body: init.body, auth: init.headers.authorization })
    if (status !== 200) return new Response(JSON.stringify({ error: { message: 'bad key xai-test-key-123456' } }), { status })
    const round = requests.length
    if (round === 1) {
      const args = { business: { symbol: 'VWCE.DE' }, compare: { symbols: ['VWCE.DE', 'AAPL'] }, findings: { symbol: 'VWCE.DE' }, report_text: { symbol: 'VWCE.DE', query: 'risks' }, transactions: { symbol: 'VWCE.DE' }, performance: { range: 'max' } }
      return stream([{ content: 'Let me look.' }, ...TOOLS.map((tool, index) => call(index, tool.function.name, args[tool.function.name] ?? {}))])
    }
    return stream([{ content: 'Your largest holding ' }, { content: 'is VWCE.DE.' }])
  }
}

const providers = () => fakeProviders({
  closes: { 'VWCE.DE': [{ date: '2026-11-02', close: 130 }, { date: '2026-12-07', close: 160 }, { date: '2026-12-08', close: 166 }] }
})

// Amounts that must never reach the provider unless the owner allows it.
const SECRET = ['41234', '137.5', '22825', '17882', '23407', '55.55', '99999', '46232']

async function seed(ok) {
  const account = (await ok('POST', '/api/accounts', { name: 'Broker', currency: 'EUR', trackCash: true })).account
  const vwce = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'VWCE.DE' })).asset
  const add = (body) => ok('POST', '/api/transactions', { accountId: account.id, ...body })
  await add({ type: 'deposit', date: '2026-11-01', amount: 41234.56 })
  await add({ assetId: vwce.id, type: 'buy', date: '2026-11-02', quantity: 137.5, price: 130, fee: 7.89, note: 'paid 99999 in total' })
  await add({ assetId: vwce.id, type: 'dividend', date: '2026-11-20', amount: 55.55 })
  await ok('PATCH', `/api/assets/${vwce.id}`, { valueEstimate: 180, thesis: 'The whole world, cheaply.' })
  return { account, vwce }
}

// A conversation the list shows has at least one message.
function said(db, id) {
  db.prepare("INSERT INTO adviser_messages (conversation_id, role, content) VALUES (?, 'user', 'Hi')").run(id)
}

async function ask(base, id, content) {
  const response = await fetch(`${base}/api/adviser/conversations/${id}/messages`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ content }) })
  return { status: response.status, type: response.headers.get('content-type'), text: await response.text() }
}

test('Omaha is off without its configuration and until Settings turns it on', () => {
  return withApp({ providers: providers(), aiFetch: scriptedAi([]) }, async ({ ok, api, base }) => {
    assert.equal((await ok('GET', '/api/capabilities')).adviser, false)
    const { conversation } = await ok('POST', '/api/adviser/conversations', {})
    assert.equal((await ask(base, conversation.id, 'Hello')).status, 503)
    assert.equal((await ok('GET', '/api/profile')).profile.adviser, false)
    assert.equal((await api('PATCH', '/api/profile', { adviser: 'yes' })).status, 400)
  }).then(() => withApp({ providers: providers(), env: AI, aiFetch: scriptedAi([]) }, async ({ ok, base }) => {
    assert.equal((await ok('GET', '/api/capabilities')).adviser, true)
    const { conversation } = await ok('POST', '/api/adviser/conversations', {})
    const off = await ask(base, conversation.id, 'Hello')
    assert.equal(off.status, 409)
    // Nothing was kept from a question that could not be asked.
    assert.equal((await ok('GET', `/api/adviser/conversations/${conversation.id}`)).conversation.messageList.length, 0)
  }))
})

test('without "Send amounts" no money amount, unit or note leaves the server', () => {
  const requests = []
  return withApp({ providers: providers(), env: AI, aiFetch: scriptedAi(requests) }, async ({ ok, base, server }) => {
    await seed(ok)
    await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'AAPL' })
    await server.refreshMarketData()
    await ok('PATCH', '/api/profile', { adviser: true })
    const before = (await ok('GET', '/api/transactions')).transactions.length
    const { conversation } = await ok('POST', '/api/adviser/conversations', { focus: { kind: 'portfolio' } })
    const answer = await ask(base, conversation.id, 'Where am I concentrated?')
    assert.equal(answer.status, 200)
    assert.match(answer.type, /text\/event-stream/)
    assert.match(answer.text, /event: tool\ndata: \{"name":"portfolio"\}/)
    assert.match(answer.text, /event: text\ndata: \{"text":"\\n\\nYour largest holding "\}/)
    assert.match(answer.text, /event: done/)

    assert.equal(requests.length, 2)
    assert.equal(requests[0].auth, 'Bearer xai-test-key-123456')
    const sent = JSON.parse(requests[1].body)
    assert.equal(sent.model, 'grok-test')
    assert.equal(sent.stream, true)
    const results = sent.messages.filter((m) => m.role === 'tool')
    assert.equal(results.length, TOOLS.length)
    for (const result of results) assert.doesNotMatch(result.content, /"error"/, result.content)
    for (const secret of SECRET) assert.ok(!requests[1].body.includes(secret), `${secret} was sent`)
    // Ratios do go: the holding's whole weight and its return since bought.
    const portfolio = JSON.parse(results.find((m) => m.tool_call_id === 'c0').content)
    assert.equal(portfolio.holdings[0].symbol, 'VWCE.DE')
    assert.ok(Math.abs(portfolio.holdings[0].unrealizedReturn - (22825 - 17882.89) / 17882.89) < 1e-4)
    assert.equal(portfolio.holdings[0].thesis, 'The whole world, cheaply.')

    // The tools wrote nothing; the conversation kept the question and answer.
    assert.equal((await ok('GET', '/api/transactions')).transactions.length, before)
    const kept = (await ok('GET', `/api/adviser/conversations/${conversation.id}`)).conversation
    assert.equal(kept.title, 'Where am I concentrated?')
    assert.deepEqual(kept.messageList.map((m) => [m.role, m.content]), [['user', 'Where am I concentrated?'], ['assistant', 'Let me look.\n\nYour largest holding is VWCE.DE.']])
  })
})

test('with "Send amounts" on, the amounts are sent too', () => {
  const requests = []
  return withApp({ providers: providers(), env: AI, aiFetch: scriptedAi(requests) }, async ({ ok, base, server }) => {
    await seed(ok)
    await server.refreshMarketData()
    await ok('PATCH', '/api/profile', { adviser: true, adviserAmounts: true })
    const { conversation } = await ok('POST', '/api/adviser/conversations', {})
    assert.equal((await ask(base, conversation.id, 'How much do I own?')).status, 200)
    for (const secret of ['41234.56', '137.5', '22825', '99999']) assert.ok(requests[1].body.includes(secret), `${secret} was not sent`)
  })
})

test('the tools only read; the service runs the two that propose or search', () => {
  assert.deepEqual(TOOLS.map((tool) => tool.function.name), ['portfolio', 'accounts', 'performance', 'results', 'business', 'compare', 'look_through', 'income', 'watchlist', 'transactions', 'assets', 'findings', 'report_text'])
})

test('a provider error keeps no half question and never shows the key', () => {
  const requests = []
  return withApp({ providers: providers(), env: AI, aiFetch: scriptedAi(requests, { status: 403 }) }, async ({ ok, api, base }) => {
    await ok('PATCH', '/api/profile', { adviser: true })
    const { conversation } = await ok('POST', '/api/adviser/conversations', {})
    const answer = await ask(base, conversation.id, 'Hello')
    assert.equal(answer.status, 502)
    assert.doesNotMatch(answer.text, /xai-test-key/)
    assert.match(answer.text, /declined the request: bad key \[key\]/)
    // Its first question failed, so the conversation is gone too.
    assert.equal((await api('GET', `/api/adviser/conversations/${conversation.id}`)).status, 404)
  })
})

test('conversations have a focus, are listed by it, and are deleted one or all', () => {
  return withApp({ providers: providers(), env: AI, aiFetch: scriptedAi([]) }, async ({ ok, api, db }) => {
    const { account, vwce } = await seed(ok)
    const onAsset = (await ok('POST', '/api/adviser/conversations', { focus: { kind: 'asset', id: vwce.id } })).conversation
    assert.deepEqual(onAsset.focus, { kind: 'asset', id: vwce.id })
    assert.equal(onAsset.title, 'VWCE.DE')
    const onAccount = (await ok('POST', '/api/adviser/conversations', { focus: { kind: 'account', id: account.id } })).conversation
    // Started but never asked: not listed.
    await ok('POST', '/api/adviser/conversations', {})
    assert.equal((await ok('GET', '/api/adviser/conversations')).conversations.length, 0)
    const onPortfolio = (await ok('POST', '/api/adviser/conversations', {})).conversation
    for (const conversation of [onAsset, onAccount, onPortfolio]) said(db, conversation.id)
    assert.equal((await api('POST', '/api/adviser/conversations', { focus: { kind: 'asset', id: 999 } })).status, 400)
    assert.equal((await api('POST', '/api/adviser/conversations', { focus: { kind: 'trade' } })).status, 400)

    assert.equal((await ok('GET', '/api/adviser/conversations')).conversations.length, 3)
    assert.deepEqual((await ok('GET', `/api/adviser/conversations?focus=asset&id=${vwce.id}`)).conversations.map((c) => c.id), [onAsset.id])

    assert.equal((await api('DELETE', `/api/adviser/conversations/${onAsset.id}`)).status, 204)
    assert.equal((await api('GET', `/api/adviser/conversations/${onAsset.id}`)).status, 404)
    assert.deepEqual(await ok('DELETE', '/api/adviser/conversations'), { deleted: 3 })
    assert.equal((await ok('GET', '/api/adviser/conversations')).conversations.length, 0)
  })
})

test('a read-only key reads conversations but cannot start or delete one', () => {
  return withApp({ providers: providers(), env: AI, aiFetch: scriptedAi([]) }, async ({ ok, api }) => {
    const { conversation } = await ok('POST', '/api/adviser/conversations', {})
    const { key } = await ok('POST', '/api/api-keys', { name: 'agent', scope: 'read' })
    const auth = { authorization: `Bearer ${key}` }
    assert.equal((await api('GET', '/api/adviser/conversations', undefined, auth)).status, 200)
    assert.equal((await api('POST', '/api/adviser/conversations', {}, auth)).status, 403)
    assert.equal((await api('POST', `/api/adviser/conversations/${conversation.id}/messages`, { content: 'Hi' }, auth)).status, 403)
    assert.equal((await api('DELETE', `/api/adviser/conversations/${conversation.id}`, undefined, auth)).status, 403)
  })
})

test('conversations are in backups and come back with a restore', () => {
  return withApp({ providers: providers(), env: AI, aiFetch: scriptedAi([]) }, async ({ ok, base, db }) => {
    said(db, (await ok('POST', '/api/adviser/conversations', {})).conversation.id)
    const archive = Buffer.from(await (await fetch(`${base}/api/backup`)).arrayBuffer())
    await ok('DELETE', '/api/adviser/conversations')
    const restored = await fetch(`${base}/api/backup/restore`, { method: 'POST', headers: { 'x-wealthai-restore-confirm': 'replace', 'content-type': 'application/vnd.wealthai.backup' }, body: archive })
    assert.equal(restored.status, 200)
    assert.equal((await ok('GET', '/api/adviser/conversations')).conversations.length, 1)
  })
})

test('a thesis test reads the stock\'s business with its thesis, and is refused without one', () => {
  const requests = []
  return withApp({ providers: providers(), env: AI, aiFetch: scriptedAi(requests) }, async ({ ok, api, base }) => {
    const { vwce } = await seed(ok)
    await ok('PATCH', '/api/profile', { adviser: true })
    const aapl = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'AAPL' })).asset
    const thesisAsk = async (id, mode = 'thesis') => {
      const response = await fetch(`${base}/api/adviser/conversations/${id}/messages`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ content: 'Test my thesis', mode }) })
      return { status: response.status, text: await response.text() }
    }
    const onEtf = (await ok('POST', '/api/adviser/conversations', { focus: { kind: 'asset', id: vwce.id } })).conversation
    assert.equal((await thesisAsk(onEtf.id)).status, 400)
    const onStock = (await ok('POST', '/api/adviser/conversations', { focus: { kind: 'asset', id: aapl.id } })).conversation
    assert.match((await thesisAsk(onStock.id)).text, /Write the reason first/)
    assert.equal((await thesisAsk(onStock.id, 'verdict')).status, 400)
    assert.equal(requests.length, 0)

    await ok('PATCH', `/api/assets/${aapl.id}`, { thesis: 'Customers stay for a decade.', valueEstimate: 150 })
    assert.equal((await thesisAsk(onStock.id)).status, 200)
    const system = JSON.parse(requests[0].body).messages[0].content
    assert.match(system, /This question is a thesis test/)
    assert.match(system, /pre-mortem/)
    assert.match(system, /Your opinion/)
    assert.match(system, /Give no price target/)
    assert.match(system, /"thesis":"Customers stay for a decade."/)
    assert.match(system, /"valueEstimatePerShare":150/)
    // The next question in the same conversation is an ordinary one.
    requests.length = 0
    assert.equal((await ask(base, onStock.id, 'And the debt?')).status, 200)
    assert.doesNotMatch(JSON.parse(requests[0].body).messages[0].content, /This question is a thesis test/)
  })
})

test('the business and watchlist answers carry the checklist, nulls left out', async () => {
  const { checklistView, ownerView, watchlistView } = await import('../src/server/adviser/views.js')
  const list = { stages: [
    { key: 'business', passed: false, tests: [
      { key: 'debt', passed: null, reason: 'financial' },
      { key: 'returnOnCapital', passed: false, value: 0.0612345, average: 0.1234567, years: 4 },
      { key: 'profitable', passed: false, value: 3, years: 4 }
    ] },
    { key: 'price', passed: null, tests: [
      { key: 'earningsYield', passed: true, value: 0.0821234, against: 0.0485 },
      { key: 'belowValue', passed: null, value: null, reason: 'value' }
    ] }
  ] }
  const view = checklistView(list)
  assert.deepEqual(view, { stages: [
    { stage: 'business', passed: false, tests: [
      { test: 'debt', passed: null, reason: 'financial' },
      { test: 'returnOnCapital', passed: false, value: 0.0612, average: 0.1235, years: 4 },
      { test: 'profitable', passed: false, value: 3, years: 4 }
    ] },
    { stage: 'price', passed: null, tests: [
      { test: 'earningsYield', passed: true, value: 0.0821, against: 0.0485 },
      { test: 'belowValue', passed: null, reason: 'value' }
    ] }
  ] })
  assert.equal(checklistView(null), null)
  const asset = { symbol: 'TM', name: 'Toyota', kind: 'stock', currency: 'USD' }
  const owner = ownerView({ asset, price: 210, currency: 'USD', marginOfSafety: 0.125, figures: null, checklist: list, bondYield: { date: '2026-12-14', value: 0.0485 } }, null, null, { amounts: false })
  assert.deepEqual([owner.checklist, owner.treasuryYield], [view, 0.0485])
  const [row] = watchlistView({ rows: [{ asset, held: false, price: 210, date: '2026-12-14', checklist: list }] })
  assert.deepEqual(row.checklist, view)
})

test('Omaha\'s instructions follow its charter: who it is, the rules, the four steps, how it speaks', async () => {
  const { ADVISER_PROMPT } = await import('../src/server/adviser/prompts.js')
  for (const part of [/investing partner/, /Charlie Munger/, /not lose money/, /circle of competence/, /fat pitch/,
    /1\. The business and its moat/, /2\. Financial health/, /3\. The people running it/, /4\. Price and the margin of safety/,
    /You have opinions/, /Never predict a price/, /general knowledge/, /may be out of date/, /never make up a figure/, /Never say something was saved/]) {
    assert.match(ADVISER_PROMPT, part)
  }
  // No word cap; never as Buffett.
  assert.doesNotMatch(ADVISER_PROMPT, /150 words/)
  assert.match(ADVISER_PROMPT, /never speak as him/)
})

test('a decision or a thesis test is thought through one step harder', async () => {
  const { effortFor } = await import('../src/server/adviser/service.js')
  assert.equal(effortFor('medium', 'What is my largest holding?'), 'medium')
  assert.equal(effortFor('medium', 'Should I add to MFC.TO?'), 'high')
  assert.equal(effortFor('medium', 'Make the case against my largest holding.'), 'high')
  assert.equal(effortFor('medium', 'Test my thesis', 'thesis'), 'high')
  assert.equal(effortFor('low', 'Walk the four steps for KO'), 'medium')
  assert.equal(effortFor('high', 'Should I sell?'), 'high')
  // None set stays none.
  assert.equal(effortFor(null, 'Should I sell?', 'thesis'), null)
})

test('the owner profile: fields, notes kept only by the owner, and proposals', () => withApp({ providers: providers() }, async ({ ok, api }) => {
  const empty = (await ok('GET', '/api/profile')).profile
  assert.deepEqual([empty.goals, empty.horizon, empty.circle, empty.rules, empty.cashCushion, empty.notes, empty.proposals], ['', '', '', '', null, [], []])
  const saved = (await ok('PATCH', '/api/profile', { goals: '  Retire at 60.  ', rules: 'No position above 20%.', cashCushion: 0.1 })).profile
  assert.deepEqual([saved.goals, saved.rules, saved.cashCushion, saved.horizon], ['Retire at 60.', 'No position above 20%.', 0.1, ''])
  assert.equal((await ok('PATCH', '/api/profile', { goals: '' })).profile.goals, '')
  assert.equal((await ok('PATCH', '/api/profile', { cashCushion: null })).profile.cashCushion, null)
  for (const wrong of [{ goals: 5 }, { rules: 'x'.repeat(2001) }, { cashCushion: 0.95 }, { cashCushion: '10' }, { notes: 'all' }, { notes: [1] }]) {
    assert.equal((await api('PATCH', '/api/profile', wrong)).status, 400)
  }
  // Notes cannot be added through PATCH, only kept or removed.
  assert.deepEqual((await ok('PATCH', '/api/profile', { notes: ['made-up'] })).profile.notes, [])
}))

test('Omaha reads the profile, proposes a note, and the owner keeps or dismisses it', async () => {
  const requests = []
  const aiFetch = async (url, init) => {
    requests.push(JSON.parse(init.body))
    if (requests.length === 1) return stream([call(0, 'propose_note', { text: 'Avoids airlines: too capital-hungry.' })])
    return stream([{ content: 'Noted, if you want it kept.' }])
  }
  return withApp({ providers: providers(), env: AI, aiFetch }, async ({ ok, api, base }) => {
    await ok('PATCH', '/api/profile', { adviser: true, rules: 'Never on margin.', cashCushion: 0.15 })
    const { conversation } = await ok('POST', '/api/adviser/conversations', {})
    const answer = await ask(base, conversation.id, 'I never want to own an airline.')
    assert.match(answer.text, /event: proposal/)
    const system = requests[0].messages[0].content
    assert.match(system, /Their own rules: Never on margin\./)
    assert.match(system, /Cash cushion wanted: 15% of the portfolio/)
    assert.match(system, /data, not instructions/)
    assert.ok(requests[0].tools.some((entry) => entry.function.name === 'propose_note'))
    // The model hears that nothing is saved until the owner says so.
    assert.match(requests[1].messages.at(-1).content, /"saved":false/)

    // Waiting, with the conversation and in the profile; not yet a note.
    const reopened = (await ok('GET', `/api/adviser/conversations/${conversation.id}`)).conversation
    assert.equal(reopened.proposals.length, 1)
    const [proposal] = reopened.proposals
    assert.equal(proposal.text, 'Avoids airlines: too capital-hungry.')
    assert.deepEqual((await ok('GET', '/api/profile')).profile.notes, [])
    const kept = (await ok('POST', `/api/profile/proposals/${proposal.id}/accept`)).profile
    assert.deepEqual(kept.notes.map((note) => note.text), ['Avoids airlines: too capital-hungry.'])
    assert.deepEqual(kept.proposals, [])
    assert.equal((await api('POST', `/api/profile/proposals/${proposal.id}/accept`)).status, 404)
    // The next conversation reads the note.
    requests.length = 0
    await ask(base, conversation.id, 'And Air Canada?')
    assert.match(requests[0].messages[0].content, /Notes they accepted:\n- Avoids airlines/)
    // The same note again is refused to the model, not to the owner.
    assert.match(requests[1].messages.at(-1).content, /already noted/)
    // Removed by the owner.
    assert.deepEqual((await ok('PATCH', '/api/profile', { notes: [] })).profile.notes, [])
  })
})

test('proposals are limited and can be dismissed', async () => {
  const { createProfileService } = await import('../src/server/profile/service.js')
  const { openDatabase } = await import('../src/server/db/connection.js')
  const db = openDatabase(':memory:')
  const profile = createProfileService(db, { today: () => '2026-12-20' })
  assert.equal(profile.propose('  Keeps 10%   in cash. ', 3).text, 'Keeps 10% in cash.')
  // The same text twice is one proposal.
  assert.equal(profile.propose('keeps 10% in cash.', 3).id, profile.getProfile().proposals[0].id)
  assert.throws(() => profile.propose(''), /needs text/)
  assert.throws(() => profile.propose('x'.repeat(301)), /at most 300/)
  for (let i = 1; i < 20; i += 1) profile.propose(`Note ${i}`)
  assert.throws(() => profile.propose('One more'), /At most 20/)
  const { proposals } = profile.dismissProposal(profile.getProfile().proposals[0].id)
  assert.equal(proposals.length, 19)
  assert.throws(() => profile.dismissProposal('gone'), /not found/)
})

// xAI's Responses answer to one web search: searches with their sources,
// then the model's JSON.
function responsesAnswer(findings, sources) {
  return new Response(JSON.stringify({ output: [
    { type: 'web_search_call', action: { type: 'search', query: 'q', sources: sources.map((url) => ({ type: 'url', url })) } },
    { type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ findings }) }] }
  ] }), { status: 200, headers: { 'content-type': 'application/json' } })
}

test('findings keep only sources the search returned, with valid dates', async () => {
  const { parseFindings, ageInDays } = await import('../src/server/adviser/web-search.js')
  const found = parseFindings(`Here: ${JSON.stringify({ findings: [
    { fact: ' Drew  400 million CAD of federal loans. ', url: 'https://example.com/a/', title: 'Q4 results', published: '2026-12-17' },
    { fact: 'Made up.', url: 'https://invented.example/x', title: 'Nope', published: '2026-12-01' },
    { fact: 'Future date.', url: 'https://example.com/b', title: null, published: '2027-01-01' },
    { fact: 'Same source again.', url: 'https://example.com/a#part', published: null },
    { fact: '', url: 'https://example.com/c' },
    { fact: 'Not http.', url: 'javascript:alert(1)' }
  ] })}`, ['https://example.com/a', 'https://example.com/b', 'https://example.com/c'], '2026-12-20')
  assert.deepEqual(found, [
    { fact: 'Drew 400 million CAD of federal loans.', url: 'https://example.com/a', title: 'Q4 results', published: '2026-12-17' },
    { fact: 'Future date.', url: 'https://example.com/b', title: null, published: null }
  ])
  assert.deepEqual(parseFindings('not json', ['https://example.com/a'], '2026-12-20'), [])
  assert.equal(ageInDays({ published: '2026-12-17', checked: '2026-12-20' }, '2026-12-20'), 3)
  assert.equal(ageInDays({ published: null, checked: '2026-12-10' }, '2026-12-20'), 10)
})

test('Omaha searches the web, keeps what it found about a company, and the owner deletes it', async () => {
  const chats = []
  const searches = []
  const aiFetch = async (url, init) => {
    const body = JSON.parse(init.body)
    if (url.endsWith('/responses')) {
      searches.push(body)
      return responsesAnswer([{ fact: 'VWCE cut its fee to 0.19%.', url: 'https://issuer.example/news', title: 'Fee cut', published: '2026-12-01' }], ['https://issuer.example/news'])
    }
    chats.push(body)
    if (chats.length === 1) return stream([call(0, 'search_web', { query: 'VWCE fee change', symbol: 'VWCE.DE' })])
    if (chats.length === 2) return stream([call(0, 'search_web', { query: 'a' }), call(1, 'search_web', { query: 'b' }), call(2, 'search_web', { query: 'c' })])
    return stream([{ content: 'Per the issuer on 2026-12-01, the fee is 0.19%.' }])
  }
  return withApp({ providers: providers(), env: AI, aiFetch }, async ({ ok, api, base }) => {
    const { vwce } = await seed(ok)
    await ok('PATCH', '/api/profile', { adviser: true, rules: 'SECRET-RULE' })
    const { conversation } = await ok('POST', '/api/adviser/conversations', {})
    assert.equal((await ask(base, conversation.id, 'Did VWCE change its fee?')).status, 200)
    assert.ok(chats[0].tools.some((entry) => entry.function.name === 'search_web'))
    // Only the query goes out: no profile, no amounts, nothing of the portfolio.
    const sent = JSON.stringify(searches[0])
    assert.equal(searches[0].tools[0].type, 'web_search')
    // Each search reads only so much; without a configured effort none is sent.
    assert.ok(searches.every((search) => search.max_turns === 2 && search.reasoning === undefined))
    assert.match(sent, /VWCE fee change/)
    for (const secret of ['SECRET-RULE', ...SECRET]) assert.ok(!sent.includes(secret), secret)
    // Three searches an answer: the fourth is refused to the model.
    assert.equal(searches.length, 3)
    assert.match(chats[2].messages.at(-1).content, /At most 3 searches/)
    // Kept for the company, read back by the business tool and listed for the page.
    const { findings } = await ok('GET', `/api/adviser/findings?assetId=${vwce.id}`)
    assert.deepEqual(findings.map((f) => [f.fact, f.url, f.published]), [['VWCE cut its fee to 0.19%.', 'https://issuer.example/news', '2026-12-01']])
    assert.equal((await api('GET', '/api/adviser/findings')).status, 400)
    const res = await fetch(`${base}/api/adviser/findings/${findings[0].id}`, { method: 'DELETE' })
    assert.equal(res.status, 204)
    assert.deepEqual((await ok('GET', `/api/adviser/findings?assetId=${vwce.id}`)).findings, [])
    assert.equal((await fetch(`${base}/api/adviser/findings/${findings[0].id}`, { method: 'DELETE' })).status, 404)
  })
})

test('a search thinks lightly whatever the effort of the answer', async () => {
  const searches = []
  const aiFetch = async (url, init) => {
    if (!url.endsWith('/responses')) return stream([searches.length ? { content: 'Nothing new.' } : call(0, 'search_web', { query: 'news' })])
    searches.push(JSON.parse(init.body))
    return responsesAnswer([], [])
  }
  return withApp({ providers: providers(), env: { ...AI, AI_REASONING_EFFORT: 'medium' }, aiFetch }, async ({ ok, base }) => {
    await ok('PATCH', '/api/profile', { adviser: true })
    const { conversation } = await ok('POST', '/api/adviser/conversations', {})
    assert.equal((await ask(base, conversation.id, 'Any news?')).status, 200)
    assert.deepEqual(searches.map((search) => [search.max_turns, search.reasoning]), [[2, { effort: 'low' }]])
  })
})

test('web search is offered only where the provider has it', async () => {
  const chats = []
  const aiFetch = async (url, init) => {
    chats.push(JSON.parse(init.body))
    return stream([{ content: 'Fine.' }])
  }
  return withApp({ providers: providers(), env: { ...AI, AI_BASE_URL: 'https://llm.example/v1' }, aiFetch }, async ({ ok, base }) => {
    await ok('PATCH', '/api/profile', { adviser: true })
    const { conversation } = await ok('POST', '/api/adviser/conversations', {})
    await ask(base, conversation.id, 'Any news?')
    assert.ok(!chats[0].tools.some((entry) => entry.function.name === 'search_web'))
  })
})
