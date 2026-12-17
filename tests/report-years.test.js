import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'

import { pdfText } from '../src/server/fact-sheets/pdf-text.js'
import { statementPages } from '../src/server/fact-sheets/report-reader.js'
import { cleanReportFigures } from '../src/server/shared/report-figures.js'
import { fakeProviders, withApp } from './helpers/app.js'
import { makePdf } from './helpers/pdf.js'

const AI = { AI_ENABLED: 'true', AI_API_KEY: 'xai-test-key-123456', AI_TEXT_MODEL: 'grok-test' }
const fixture = (name) => fs.readFileSync(new URL(`./fixtures/encrypted-${name}.pdf`, import.meta.url))

test('a PDF locked only against editing opens with the empty password; one that needs a password does not', () => {
  // Written by another tool (pypdf): RC4 128-bit, AES-128 and AES-256.
  for (const name of ['rc4', 'aes128', 'aes256']) {
    const text = pdfText(fixture(name))
    assert.ok(text.startsWith('Consolidated Statements of Cash Flows\n'), `${name}: ${text}`)
    assert.ok(text.includes('Cash from operating activities 412,345 398,120'), name)
  }
  assert.throws(() => pdfText(fixture('password')), /encrypted/)
})

test('the statement pages are picked from a report, not the notes about them', () => {
  const pages = [
    'Message from the president\nRevenue grew.',
    'Consolidated Statements of Income\nRevenue 1,200 1,000',
    'Net income 130 100',
    'Management discussion\nThe consolidated statements of cash flows show 1 thing.',
    'Notes to the consolidated financial statements\nConsolidated balance sheets are prepared 2026',
    'Consolidated Statements of Cash Flows\nCash from operations 150 90'
  ]
  const text = statementPages(pages)
  assert.deepEqual([...text.matchAll(/\[Page (\d+)\]/g)].map((match) => Number(match[1])), [2, 3, 6])
  assert.equal(statementPages(['Consolidated Statements of Income 1', 'Nothing']), null)
})

test('figures read from a report keep the market data\'s signs; blanks stay unknown', () => {
  assert.deepEqual(cleanReportFigures({ revenue: '1200', netIncome: -5, capitalExpenditures: 60, depreciation: -30, grossProfit: null, equity: '', other: 7, longTermDebt: 'x' }),
    { revenue: 1200, netIncome: -5, capitalExpenditures: -60, depreciation: 30 })
})

const STATEMENTS = [
  'BT /F1 10 Tf 1 0 0 1 72 700 Tm (Consolidated Statements of Income) Tj',
  '1 0 0 1 72 686 Tm (For the year ended October 31, 2026, in thousands of US dollars) Tj',
  '1 0 0 1 72 672 Tm (Revenue 1,200 1,000) Tj 1 0 0 1 72 658 Tm (Net income 130 100) Tj',
  `1 0 0 1 72 100 Tm (${'The accompanying notes are an integral part of these statements. '.repeat(4)}) Tj ET`
].join('\n')

const REPLY = {
  matches: true, periodEnd: '2026-10-31', currency: 'USD', unit: 1000, note: 'A 53-week year.',
  figures: { revenue: 1200, netIncome: 130, pretaxIncome: 170, interestExpense: 10, equity: 600, capitalExpenditures: 60, depreciation: 30, workingCapitalChange: 5, operatingCashFlow: 160, bogus: 1 }
}

function scriptedAi(requests, reply) {
  return async (url, init) => {
    requests.push(JSON.parse(init.body))
    const body = `data: ${JSON.stringify({ choices: [{ delta: { content: JSON.stringify(reply) } }] })}\n\ndata: [DONE]\n\n`
    return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } })
  }
}

const US = () => ({
  source: 'nasdaq',
  currency: 'USD',
  years: [
    { periodEnd: '2024-12-31', figures: { revenue: 800000, netIncome: 90000, equity: 400000 } },
    { periodEnd: '2025-12-31', figures: { revenue: 1000000, netIncome: 100000, equity: 500000 } }
  ],
  current: { marketValue: 2000 }
})

test('a year read from a report is proposed, checked, saved, used and kept until the source has it', () => {
  const requests = []
  const figures = US()
  const providers = fakeProviders({ closes: { AAPL: [{ date: '2026-12-08', close: 20 }] }, financials: { AAPL: figures } })
  return withApp({ providers, env: AI, aiFetch: scriptedAi(requests, REPLY) }, async ({ ok, api, base, db, server }) => {
    const account = (await ok('POST', '/api/accounts', { name: 'Broker', currency: 'USD' })).account
    const aapl = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'AAPL' })).asset
    await ok('POST', '/api/transactions', { accountId: account.id, assetId: aapl.id, type: 'buy', date: '2026-01-05', quantity: 13.7, price: 15.25 })
    await server.refreshMarketData()

    const read = (body, type = 'application/pdf') => fetch(`${base}/api/assets/${aapl.id}/annual-report`, { method: 'POST', headers: { 'content-type': type }, body })
    assert.equal((await read(makePdf(STATEMENTS))).status, 409) // the Adviser is off
    await ok('PATCH', '/api/profile', { adviser: true })
    assert.equal((await read(Buffer.from('a,b'), 'text/csv')).status, 415)

    const answer = await read(makePdf(STATEMENTS, { compress: true }))
    assert.equal(answer.status, 200)
    const { proposal } = await answer.json()
    assert.equal(proposal.periodEnd, '2026-10-31')
    assert.equal(proposal.currency, 'USD')
    assert.equal(proposal.note, 'A 53-week year.')
    assert.equal(proposal.problem, null)
    // In full units; spending is money out; operating earnings worked out.
    assert.deepEqual(proposal.figures, { revenue: 1_200_000, netIncome: 130_000, pretaxIncome: 170_000, interestExpense: 10_000, equity: 600_000, capitalExpenditures: -60_000, depreciation: 30_000, workingCapitalChange: 5_000, operatingCashFlow: 160_000, operatingEarnings: 180_000 })
    assert.deepEqual(proposal.derived, ['operatingEarnings'])
    // Only the statements' text and the company go out, never the owner's amounts.
    const sent = JSON.stringify(requests[0])
    assert.ok(sent.includes('Revenue 1,200 1,000') && sent.includes('AAPL'))
    for (const amount of ['13.7', '15.25']) assert.ok(!sent.includes(amount), amount)
    // Reading saves nothing.
    assert.equal((await ok('GET', `/api/portfolio/assets/${aapl.id}/owner`)).figures.years.length, 2)

    const url = `/api/assets/${aapl.id}/report-years`
    assert.equal((await api('POST', url, { ...proposal, periodEnd: '2025-12-20' })).status, 409) // the source has that year
    assert.equal((await api('POST', url, { ...proposal, currency: 'CAD' })).status, 409)
    assert.equal((await api('POST', url, { ...proposal, figures: { revenue: 1 } })).status, 400)
    assert.equal((await api('POST', url, { ...proposal, periodEnd: '2027-01-31' })).status, 400)
    const saved = await api('POST', url, { periodEnd: proposal.periodEnd, currency: 'USD', figures: proposal.figures })
    assert.equal(saved.status, 201)

    let view = await ok('GET', `/api/portfolio/assets/${aapl.id}/owner`)
    assert.equal(view.figures.source, 'nasdaq')
    assert.deepEqual(view.figures.reportYears, ['2026-10-31'])
    assert.deepEqual(view.figures.years.map((year) => year.periodEnd), ['2026-10-31', '2025-12-31', '2024-12-31'])
    // Per-share figures come from the newest year: 100 shares at 20.
    assert.equal(view.figures.current.eps, 1300)
    // Saving the same year again replaces it.
    await ok('POST', url, { periodEnd: '2026-10-31', currency: 'USD', figures: { ...proposal.figures, netIncome: 140_000 } })
    assert.equal((await ok('GET', `/api/portfolio/assets/${aapl.id}/owner`)).figures.current.eps, 1400)

    // A fetch without that year keeps it; one with it (within a month) replaces it.
    db.exec('DELETE FROM financial_checks')
    await server.refreshMarketData()
    view = await ok('GET', `/api/portfolio/assets/${aapl.id}/owner`)
    assert.deepEqual(view.figures.reportYears, ['2026-10-31'])
    figures.years.push({ periodEnd: '2026-11-01', figures: { revenue: 1_250_000, netIncome: 150_000, equity: 610_000 } })
    db.exec('DELETE FROM financial_checks')
    await server.refreshMarketData()
    view = await ok('GET', `/api/portfolio/assets/${aapl.id}/owner`)
    assert.deepEqual(view.figures.reportYears, [])
    assert.deepEqual(view.figures.years.map((year) => year.periodEnd), ['2026-11-01', '2025-12-31', '2024-12-31'])

    // Removed by the owner.
    await ok('POST', url, { periodEnd: '2023-12-31', currency: 'USD', figures: { revenue: 700_000, netIncome: 80_000 } })
    assert.equal((await api('DELETE', `${url}/2023-12-31`)).status, 204)
    assert.equal((await api('DELETE', `${url}/2023-12-31`)).status, 404)
    assert.deepEqual((await ok('GET', `/api/portfolio/assets/${aapl.id}/owner`)).figures.reportYears, [])
  })
})

test('a report about another company, or of a quarter, is refused', () => {
  const providers = fakeProviders({ financials: { AAPL: US() } })
  return withApp({ providers, env: AI, aiFetch: scriptedAi([], { matches: false, note: 'This is Microsoft.' }) }, async ({ ok, base }) => {
    const aapl = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'AAPL' })).asset
    await ok('PATCH', '/api/profile', { adviser: true })
    const answer = await fetch(`${base}/api/assets/${aapl.id}/annual-report`, { method: 'POST', headers: { 'content-type': 'application/pdf' }, body: makePdf(STATEMENTS) })
    assert.equal(answer.status, 422)
    assert.match((await answer.json()).error, /not about .*This is Microsoft\./)
  }).then(() => withApp({ providers, env: AI, aiFetch: scriptedAi([], { matches: true, periodEnd: null, figures: {}, note: 'A quarterly report.' }) }, async ({ ok, base }) => {
    const aapl = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'AAPL' })).asset
    await ok('PATCH', '/api/profile', { adviser: true })
    const answer = await fetch(`${base}/api/assets/${aapl.id}/annual-report`, { method: 'POST', headers: { 'content-type': 'application/pdf' }, body: makePdf(STATEMENTS) })
    assert.equal(answer.status, 422)
    assert.match((await answer.json()).error, /No fiscal year .*quarterly report/)
  }))
})
