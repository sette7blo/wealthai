import assert from 'node:assert/strict'
import test from 'node:test'

import { isSection, passages, searchReports, stem, words } from '../src/server/fact-sheets/report-search.js'
import { fakeProviders, withApp } from './helpers/app.js'
import { makePdf } from './helpers/pdf.js'

const filler = (word) => `The ${word} department went on as before with nothing new to tell its owners this time. `.repeat(6)
const pages = [
  { page: 1, text: `ABC 2025 REPORT 1\nLETTER TO SHAREHOLDERS\nWe made a mistake: we bought a rival at too high a price and wrote it down.\n${filler('letters')}` },
  { page: 2, text: `ABC 2025 REPORT 2\n6.3 Capital Management\nWe repurchase shares only when they trade below what we think they are worth.\n${filler('treasury')}` },
  { page: 3, text: `ABC 2025 REPORT 3\n11.0 Forward-Looking Information\nWe may repurchase shares, and share repurchases may differ.\n${filler('legal')}` },
  { page: 4, text: `ABC 2025 REPORT 4\nRepurchase of shares 1,234 5,678 9,012 3,456 7,890 1,234 5,678\n${filler('tables')}` }
]
const report = { id: 1, title: 'Annual report', pages }

test('words meet in their short forms, common ones left out', () => {
  assert.deepEqual(words('What did the Company say about acquisitions and risks?'), ['acquisition', 'risk'])
  assert.equal(stem('repurchases'), stem('repurchase'))
  assert.equal(stem('policies'), stem('policy'))
})

test('sections are headings, not sentences or rows of figures', () => {
  for (const line of ['6.3 Capital Management', 'LETTER TO SHAREHOLDERS', 'Risk Factors', 'Item 1A. Risk Factors']) assert.ok(isSection(line), line)
  for (const line of ['15.8 percent compared to the prior year due to', 'We repurchase shares.', 'Revenue 1,200 1,000', 'Risk factors ........ 12']) assert.ok(!isSection(line), line)
})

test('the best passage comes first, with its section and page', () => {
  const [first] = searchReports([report], 'share repurchases')
  assert.deepEqual([first.page, first.section], [2, '6.3 Capital Management'])
  assert.match(searchReports([report], 'mistakes')[0].text, /too high a price/)
  assert.deepEqual(searchReports([report], 'unicorns'), [])
  assert.deepEqual(searchReports([report], 'the of and'), [])
  // The running header is on no passage; none is long.
  for (const passage of passages(pages)) {
    assert.doesNotMatch(passage.text, /2025 REPORT/)
    assert.ok(passage.text.length < 1300, String(passage.text.length))
  }
  assert.ok(passages([{ page: 1, text: 'word '.repeat(5000) }]).every((passage) => passage.text.length <= 1000))
  assert.ok(searchReports([{ ...report, pages: Array.from({ length: 40 }, (_, i) => ({ page: i + 1, text: `Risks number ${'abcdefghij'[i % 10].repeat(i + 2)} are many here in this place, as told.` })) }], 'risks').length <= 6)
})

const AI = { AI_ENABLED: 'true', AI_API_KEY: 'xai-test-key-123456', AI_TEXT_MODEL: 'grok-test' }
const stream = (...deltas) => new Response(deltas.map((delta) => `data: ${JSON.stringify({ choices: [{ delta }] })}\n\n`).join('') + 'data: [DONE]\n\n', { status: 200 })
const line = (y, text) => `1 0 0 1 72 ${y} Tm (${text}) Tj`
const pdf = (text) => makePdf(`BT /F1 10 Tf ${line(700, 'LETTER TO SHAREHOLDERS')} ${line(680, text)} ${line(660, filler('letters'))} ET`)

test('a report is kept as text, looked up by Omaha, and deleted', () => {
  const sent = []
  const aiFetch = async (url, init) => {
    sent.push(JSON.parse(init.body))
    return sent.at(-1).messages.at(-1).role === 'tool' ? stream({ content: 'They said so.' })
      : stream({ tool_calls: [{ index: 0, id: 'c0', function: { name: 'report_text', arguments: '{"symbol":"AAPL","query":"mistake rival price"}' } }] })
  }
  return withApp({ providers: fakeProviders(), env: AI, aiFetch }, async ({ ok, base }) => {
    const add = async (providerId) => (await ok('POST', '/api/assets', { provider: 'yahoo', providerId })).asset
    const [stock, fund] = [await add('AAPL'), await add('VWCE.DE')]
    const keep = (body, { id = stock.id, title = 'Annual report', periodEnd = '2025-09-30' } = {}) =>
      fetch(`${base}/api/assets/${id}/reports?${new URLSearchParams({ title, periodEnd })}`, { method: 'POST', headers: { 'content-type': 'application/pdf' }, body })
    const list = async () => (await ok('GET', `/api/assets/${stock.id}/reports`)).reports

    // Omaha need not be on, and hears nothing.
    const first = await keep(pdf('Apple made a mistake: it bought a rival at too high a price.'))
    assert.equal(first.status, 201)
    const { report: kept, namesCompany } = await first.json()
    assert.deepEqual([kept.title, kept.periodEnd, kept.pages, namesCompany], ['Annual report', '2025-09-30', 1, true])
    assert.equal(sent.length, 0)
    assert.equal((await (await keep(pdf('Another firm altogether.'), { title: 'Other' })).json()).namesCompany, false)
    // The same title and year is replaced.
    await keep(pdf('Apple made a mistake: it bought a rival at too high a price.'), { title: 'annual report' })
    assert.equal((await list()).length, 2)

    assert.equal((await keep(Buffer.from('a,b'))).status, 415)
    assert.equal((await keep(pdf('x'), { title: '' })).status, 400)
    assert.equal((await keep(pdf('x'), { periodEnd: '2027-09-30' })).status, 400)
    assert.equal((await keep(pdf('x'), { id: fund.id })).status, 400)
    for (let i = 0; i < 10; i += 1) assert.equal((await keep(pdf('x'), { title: `R${i}` })).status, 201)
    assert.equal((await keep(pdf('x'), { title: 'One more' })).status, 409)

    await ok('PATCH', '/api/profile', { adviser: true })
    const { conversation } = await ok('POST', '/api/adviser/conversations', { focus: { kind: 'asset', id: stock.id } })
    await (await fetch(`${base}/api/adviser/conversations/${conversation.id}/messages`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"content":"What went wrong?"}' })).text()
    const answer = JSON.parse(sent.at(-1).messages.at(-1).content)
    assert.match(answer.passages[0].text, /bought a rival/)
    assert.deepEqual([answer.passages[0].fiscalYearEnd, answer.passages[0].section, answer.passages[0].page], ['2025-09-30', 'LETTER TO SHAREHOLDERS', 1])

    const remove = (id, asset = stock.id) => fetch(`${base}/api/assets/${asset}/reports/${id}`, { method: 'DELETE' })
    const [{ id }] = await list()
    assert.equal((await remove(id, fund.id)).status, 404)
    assert.equal((await remove(id)).status, 204)
    assert.equal((await list()).length, 11)
  })
})
