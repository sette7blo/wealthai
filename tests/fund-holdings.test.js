import assert from 'node:assert/strict'
import test from 'node:test'

import { portfolioView } from '../src/server/adviser/views.js'
import { companyKey, underlying } from '../src/server/portfolio/underlying.js'
import { fakeProviders, withApp } from './helpers/app.js'
import { makePdf } from './helpers/pdf.js'

const AI = { AI_ENABLED: 'true', AI_API_KEY: 'xai-test-key-123456', AI_TEXT_MODEL: 'grok-test' }

test('company names match without their legal suffixes', () => {
  assert.equal(companyKey('Amazon.com, Inc.'), 'amazon')
  assert.equal(companyKey('Amazon'), 'amazon')
  assert.equal(companyKey('Transat A.T. Inc.'), 'transat')
  assert.equal(companyKey('Eli Lilly & Co.'), 'eli lilly')
  assert.equal(companyKey('Manulife Financial Corporation'), 'manulife financial')
})

test('funds are seen through their listed holdings; each company counts once', () => {
  const asset = (id, symbol, name, kind = 'stock') => ({ id, symbol, name, kind })
  const holdings = [
    { asset: asset(1, 'AMZN', 'Amazon.com, Inc.'), valueBase: 200 },
    { asset: asset(3, 'MFC', 'Manulife Financial Corporation'), valueBase: 50 },
    { asset: asset(4, 'MFC.TO', 'Manulife Financial Corporation'), valueBase: 50 },
    { asset: asset(10, 'HHIS.TO', 'Harvest Diversified High Income Shares ETF', 'etf'), valueBase: 400 },
    { asset: asset(6, 'VFV.TO', 'Vanguard S&P 500 Index ETF', 'etf'), valueBase: 200 },
    { asset: { kind: 'cash' }, valueBase: 100 }
  ]
  assert.equal(underlying(holdings, new Map()), null)
  const breakdowns = new Map([[10, { holdings: [
    { name: 'Amazon', symbol: null, weight: 10 },
    { name: 'Microsoft', symbol: null, weight: 5 },
    { name: 'Manulife', symbol: 'MFC:US', weight: 5 }
  ] }]])
  const { rows, coverage } = underlying(holdings, breakdowns)
  const byKey = Object.fromEntries(rows.map((row) => [row.key, row]))
  assert.equal(byKey['c:amazon'].valueBase, 240)
  assert.equal(byKey['c:amazon'].directShare, 0.2)
  assert.deepEqual(byKey['c:amazon'].through.map((via) => [via.symbol, via.share]), [['HHIS.TO', 0.04]])
  assert.equal(byKey['c:amazon'].assetId, 1)
  assert.equal(byKey['c:manulife financial'].valueBase, 120)
  assert.equal(byKey['c:microsoft'].assetId, null)
  assert.equal(byKey['r:10'].valueBase, 320)
  assert.equal(byKey['f:6'].valueBase, 200)
  assert.equal(byKey.cash.valueBase, 100)
  assert.equal(rows.reduce((sum, row) => sum + row.share, 0).toFixed(6), '1.000000')
  assert.deepEqual(coverage, [{ symbol: 'HHIS.TO', assetId: 10, covered: 0.2, count: 3 }])
})

function scriptedAi(reply) {
  return async () => new Response(`data: ${JSON.stringify({ choices: [{ delta: { content: JSON.stringify(reply) } }] })}\n\ndata: [DONE]\n\n`, { status: 200, headers: { 'content-type': 'text/event-stream' } })
}

const SHEET = `BT /F1 10 Tf 72 700 Td (Top 10 holdings) Tj 0 -14 Td (${'Apple Inc. 7.7 % Microsoft Corp. 5.9 % '.repeat(8)}) Tj ET`

test('a fact sheet\'s holdings are proposed, saved with the split and seen through on the Overview', () => {
  const reply = {
    matches: true, asOf: '2026-10-31', note: '', sectors: [], countries: [],
    holdings: [{ name: 'Apple Inc.', symbol: 'aapl', weight: 7.7 }, { name: 'Microsoft Corp.', symbol: null, weight: 5.9 }, { name: 'Cash', weight: -0.4 }, { name: '', weight: 3 }]
  }
  const documentFetch = async () => ({ bytes: makePdf(SHEET), type: 'application/pdf' })
  const providers = fakeProviders({ closes: { 'VWCE.DE': [{ date: '2026-12-08', close: 100 }] } })
  return withApp({ providers, env: AI, aiFetch: scriptedAi(reply), documentFetch }, async ({ ok, api, server }) => {
    const account = (await ok('POST', '/api/accounts', { name: 'Broker', currency: 'EUR' })).account
    const etf = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'VWCE.DE' })).asset
    await ok('POST', '/api/transactions', { accountId: account.id, assetId: etf.id, type: 'buy', date: '2026-12-01', quantity: 10, price: 90 })
    await server.refreshMarketData()
    await ok('PATCH', '/api/profile', { adviser: true })

    const { proposal } = await ok('POST', `/api/assets/${etf.id}/fact-sheet`, { url: 'https://issuer.example/vwce.pdf' })
    assert.deepEqual(proposal.holdings, [{ name: 'Apple Inc.', symbol: 'AAPL', weight: 7.7 }, { name: 'Microsoft Corp.', symbol: null, weight: 5.9 }])
    assert.equal((await ok('GET', '/api/portfolio/summary')).underlying, null)

    const path = `/api/assets/${etf.id}/breakdown`
    assert.equal((await api('PUT', path, { holdings: [{ name: 'Apple', weight: 80 }, { name: 'Microsoft', weight: 30 }] })).status, 400)
    assert.equal((await api('PUT', path, { holdings: [{ name: 'Apple', weight: 'a lot' }] })).status, 400)
    assert.equal((await api('PUT', path, { holdings: Array.from({ length: 26 }, (_, index) => ({ name: `Company ${index}`, weight: 1 })) })).status, 400)
    // Holdings alone can be saved; the same name twice is one row.
    const { breakdown } = await ok('PUT', path, { holdings: [...proposal.holdings, { name: 'apple inc.', weight: 0.3 }] })
    assert.deepEqual(breakdown.holdings, [{ name: 'Apple Inc.', symbol: 'AAPL', weight: 8 }, { name: 'Microsoft Corp.', symbol: null, weight: 5.9 }])
    assert.deepEqual(breakdown.sectors, [])

    // 10 units at 100: 80 Apple, 59 Microsoft, 861 the rest of the fund.
    const { underlying: seen, allocation } = await ok('GET', '/api/portfolio/summary')
    assert.deepEqual(seen.rows.map((row) => [row.label, row.kind, Math.round(row.valueBase)]), [
      ['VWCE.DE, the rest of the fund', 'rest', 861], ['Apple Inc.', 'company', 80], ['Microsoft Corp.', 'company', 59]
    ])
    assert.deepEqual(seen.coverage.map((fund) => [fund.symbol, fund.covered, fund.count]), [['VWCE.DE', 0.139, 2]])
    // The sector allocation is not changed by holdings.
    assert.deepEqual(allocation.sector.map((slice) => slice.label), ['Not set'])

    // The Adviser sees it too.
    const view = portfolioView(await ok('GET', '/api/portfolio/summary'), { amounts: false })
    assert.deepEqual(view.underlying.rows[1], { label: 'Apple Inc.', symbol: 'AAPL', kind: 'company', share: 0.08, directShare: 0, through: [{ fund: 'VWCE.DE', share: 0.08 }] })
    assert.deepEqual(view.underlying.fundsSeenThrough, [{ fund: 'VWCE.DE', coveredOfFund: 0.139, holdingsListed: 2 }])

    assert.equal((await api('DELETE', path)).status, 204)
    assert.equal((await ok('GET', '/api/portfolio/summary')).underlying, null)
  })
})
