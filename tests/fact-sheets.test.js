import assert from 'node:assert/strict'
import test from 'node:test'

import { pdfText } from '../src/server/fact-sheets/pdf-text.js'
import { htmlText, documentText } from '../src/server/fact-sheets/document-text.js'
import { checkUrl, isPublicAddress } from '../src/server/fact-sheets/fetch-document.js'
import { allocation } from '../src/server/portfolio/allocation.js'
import { fakeProviders, withApp } from './helpers/app.js'
import { makePdf, unicodeShow } from './helpers/pdf.js'
import { makeXlsx } from './helpers/xlsx.js'
import { sheetText } from '../src/server/fact-sheets/sheet-text.js'

const AI = { AI_ENABLED: 'true', AI_API_KEY: 'xai-test-key-123456', AI_TEXT_MODEL: 'grok-test' }

const SHEET = [
  'BT /F1 10 Tf 1 0 0 1 72 700 Tm (Sector weighting) Tj',
  '0 -14 Td (Information Technology) Tj 1 0 0 1 300 686 Tm (37.4 %) Tj',
  '1 0 0 1 72 672 Tm [(Fin) 20 (ancials)] TJ 1 0 0 1 300 672 Tm (12.2 %) Tj',
  "1 0 0 1 72 658 Tm (Benchmark) Tj T* (As of October 31, 2026) Tj (Total 100.0 \\(rounded\\)) ' ET",
  'BT /F1 10 Tf 72 640 Td [(Fund) -400 (A)] TJ ET',
  `BT /F1 7 Tf 72 100 Td (${'Past performance is no guarantee of future results. '.repeat(4)}) Tj ET`
].join('\n')

test('a PDF\'s text reads line by line, plain, compressed and packed in object streams', () => {
  for (const options of [{}, { compress: true }, { compress: true, objectStream: true }]) {
    const text = pdfText(makePdf(SHEET, options))
    const lines = text.split('\n')
    assert.ok(lines.includes('Information Technology 37.4 %'), `${JSON.stringify(options)}: ${text}`)
    assert.ok(lines.includes('Financials 12.2 %'))
    assert.ok(lines.includes('As of October 31, 2026'))
    assert.ok(lines.includes('Total 100.0 (rounded)'))
    // A wide gap inside TJ is a space; a small kern is not.
    assert.ok(lines.includes('Fund A'))
  }
})

test('text placed by the graphics matrix (cm) lines up by where it lands', () => {
  const cell = (x, y, text) => `q 1 0 0 1 ${x} ${y} cm BT /F1 9 Tf 1 0 0 1 0 0 Tm (${text}) Tj ET Q`
  const content = [cell(72, 700, 'Energy'), cell(300, 700, '4.0%'), cell(72, 686, 'Utilities'), 'q 1 0 0 1 0 -14 cm', cell(300, 700, '2.5%'), 'Q'].join('\n')
  assert.equal(pdfText(makePdf(content)), 'Energy 4.0%\nUtilities 2.5%')
})

test('two-byte fonts read through their ToUnicode map; encodings use glyph names', () => {
  assert.equal(pdfText(makePdf(unicodeShow(), { compress: true, unicode: true })), 'Health Care 9.5%')
  // /Differences maps code 128 to an em dash, 129 to a percent sign.
  assert.equal(pdfText(makePdf('BT /F1 9 Tf 72 700 Td (5\\200\\201) Tj ET')), '5—%')
})

test('broken or hostile PDFs give no text rather than an error', () => {
  assert.equal(pdfText(Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 9 0 R >> endobj\n')), '')
  const truncated = makePdf(SHEET, { compress: true })
  assert.doesNotThrow(() => pdfText(truncated.subarray(0, truncated.length / 2)))
  assert.equal(documentText(Buffer.from('<html><body><script>alert(1)</script><p>' + 'Energy 4.0% '.repeat(30) + '</p></body></html>'), 'text/html').startsWith('Energy 4.0%'), true)
  assert.throws(() => documentText(makePdf('BT ET')), /No fact-sheet text/)
  assert.throws(() => documentText(Buffer.from([1, 2, 3]), 'image/png'), /not a PDF/)
})

test('a web page keeps its words, not its markup', () => {
  assert.equal(htmlText('<style>p{}</style><table><tr><td>Energy</td><td>4.0&#37;</td></tr><tr><td>Utilities&nbsp;&amp; more</td></tr></table>'), 'Energy 4.0%\nUtilities & more')
})

test('a holdings spreadsheet reads as rows of cells; dates as dates; a CSV as text', () => {
  const rows = [
    ['AS_OF_DATE', 'Name', 'Ticker', 'Weight', 'Sector'],
    [46356, 'Harvest Amazon Enhanced High Income Shares ETF', 'AMHE CN', 7.3, 'Consumer Discretionary'],
    [46356, 'Fonds & Co <A>', 'X', 2.05, 'Financials']
  ]
  const text = sheetText(makeXlsx(rows))
  assert.equal(text, 'AS_OF_DATE | Name | Ticker | Weight | Sector\n2026-11-30 | Harvest Amazon Enhanced High Income Shares ETF | AMHE CN | 7.3 | Consumer Discretionary\n2026-11-30 | Fonds & Co <A> | X | 2.05 | Financials')
  // Stored without compression, too.
  assert.equal(sheetText(makeXlsx(rows, { store: true })), text)
  const padded = [...rows, ...Array.from({ length: 12 }, (_, i) => [46356, `Holding ${i}`, 'T', 1, 'Energy'])]
  assert.ok(documentText(makeXlsx(padded), 'application/octet-stream').includes('Holding 11'))
  const csv = Buffer.from(`Name,Weight\n${Array.from({ length: 20 }, (_, i) => `Company number ${i},${i}.5`).join('\n')}`)
  assert.ok(documentText(csv, 'application/octet-stream').startsWith('Name,Weight'))
  // A zip that is not a spreadsheet, or a broken one, is refused, not crashed on.
  assert.throws(() => sheetText(makeXlsx(rows, { sheetName: 'xl/other.xml' })), /not a spreadsheet/)
  assert.throws(() => sheetText(makeXlsx(rows).subarray(0, 60)), /could not be read/)
  assert.throws(() => documentText(Buffer.from([0, 1, 2, 3, 4, 5, 0, 7]), ''), /not a PDF, a spreadsheet or a web page/)
})

test('only public http(s) addresses are fetched', () => {
  for (const address of ['127.0.0.1', '10.1.2.3', '192.168.1.10', '172.20.0.1', '169.254.169.254', '::1', 'fd00::1', '::ffff:10.0.0.1', '100.64.1.1']) assert.equal(isPublicAddress(address), false, address)
  for (const address of ['8.8.8.8', '172.32.0.1', '2606:4700::1111']) assert.equal(isPublicAddress(address), true, address)
  assert.throws(() => checkUrl('file:///etc/passwd'), /http and https/)
  assert.throws(() => checkUrl('http://127.0.0.1:3193/api/backup'), /private network/)
  assert.throws(() => checkUrl('http://[::1]/'), /private network/)
  assert.throws(() => checkUrl('https://user:pw@example.com/'), /user name/)
  assert.throws(() => checkUrl('not a link'), /full address/)
  assert.equal(checkUrl('https://fund-docs.vanguard.com/x.pdf').hostname, 'fund-docs.vanguard.com')
})

test('allocation spreads a fund over its split; what the split leaves out is Not set', () => {
  const holdings = [
    { asset: { id: 1, symbol: 'A', kind: 'etf', currency: 'CAD', country: null, sector: null }, valueBase: 1000, accounts: [] },
    { asset: { id: 2, symbol: 'B', kind: 'stock', currency: 'USD', country: 'United States', sector: 'Financials' }, valueBase: 500, accounts: [] },
    { asset: { id: 3, symbol: 'C', kind: 'etf', currency: 'CAD', country: 'Canada', sector: null }, valueBase: 500, accounts: [] }
  ]
  const breakdowns = new Map([[1, {
    sectors: [{ name: 'Information Technology', weight: 60 }, { name: 'Financials', weight: 30 }],
    countries: [{ name: 'United States', weight: 50.5 }, { name: 'Canada', weight: 50.5 }]
  }]])
  const result = allocation(holdings, new Map(), breakdowns)
  const sector = Object.fromEntries(result.sector.map((slice) => [slice.label, slice.valueBase]))
  // 1000 x 60% IT; 1000 x 30% + 500 Financials; 10% of the fund plus fund 3 unset.
  assert.deepEqual(sector, { 'Information Technology': 600, Financials: 800, 'Not set': 600 })
  // Not set names the asset that has no sector, not the fund its split leaves short.
  assert.deepEqual(result.sector.find((slice) => slice.key === '').assets, [{ id: 3, symbol: 'C' }])
  assert.equal(result.country.find((slice) => slice.key === ''), undefined)
  const country = Object.fromEntries(result.country.map((slice) => [slice.label, Math.round(slice.valueBase * 100) / 100]))
  // 101% is rounding: scaled to 100%, 500 each. Fund 3 keeps its own country.
  assert.deepEqual(country, { 'United States': 1000, Canada: 1000 })
  assert.equal(result.sector.reduce((sum, slice) => sum + slice.share, 0).toFixed(6), '1.000000')
})

function scriptedAi(requests, reply) {
  return async (url, init) => {
    requests.push(JSON.parse(init.body))
    const body = `data: ${JSON.stringify({ choices: [{ delta: { content: JSON.stringify(reply) } }] })}\n\ndata: [DONE]\n\n`
    return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } })
  }
}

const PROPOSAL = {
  matches: true, asOf: '2026-10-31', mer: 0.22, note: '',
  sectors: [{ name: 'Technology', weight: 37.4 }, { name: 'Financial Services', weight: 12.2 }, { name: 'Cash', weight: 0.4 }, { name: 'Energy', weight: -1 }],
  countries: [{ name: 'USA', weight: 100 }]
}

const providers = () => fakeProviders({ closes: { 'VWCE.DE': [{ date: '2026-12-08', close: 100 }] } })

test('a fact sheet becomes a proposed split; only its text is sent; saving is the owner\'s', () => {
  const requests = []
  const fetched = []
  const documentFetch = async (url) => {
    fetched.push(url)
    return { bytes: makePdf(SHEET, { compress: true }), type: 'application/pdf' }
  }
  return withApp({ providers: providers(), env: AI, aiFetch: scriptedAi(requests, PROPOSAL), documentFetch }, async ({ ok, api, base, server }) => {
    const account = (await ok('POST', '/api/accounts', { name: 'Broker', currency: 'EUR' })).account
    const etf = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'VWCE.DE' })).asset
    const stock = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'AAPL' })).asset
    await ok('POST', '/api/transactions', { accountId: account.id, assetId: etf.id, type: 'buy', date: '2026-12-01', quantity: 31.7, price: 97.13 })
    await server.refreshMarketData()

    const url = `/api/assets/${etf.id}/fact-sheet`
    assert.equal((await api('POST', url, { url: 'https://issuer.example/vwce.pdf' })).status, 409) // the Adviser is off
    await ok('PATCH', '/api/profile', { adviser: true })
    assert.equal((await api('POST', `/api/assets/${stock.id}/fact-sheet`, { url: 'https://issuer.example/x.pdf' })).status, 400)

    const { proposal } = await ok('POST', url, { url: 'https://issuer.example/vwce.pdf' })
    assert.deepEqual(fetched, ['https://issuer.example/vwce.pdf'])
    assert.equal(proposal.asOf, '2026-10-31')
    assert.equal(proposal.mer, 0.22)
    assert.deepEqual(proposal.sectors, [{ name: 'Information Technology', weight: 37.4 }, { name: 'Financials', weight: 12.2 }, { name: 'Other', weight: 0.4 }])
    assert.deepEqual(proposal.countries, [{ name: 'United States', weight: 100 }])
    const sent = JSON.stringify(requests[0])
    assert.ok(sent.includes('Information Technology 37.4 %'))
    assert.ok(sent.includes('VWCE.DE'))
    for (const amount of ['31.7', '97.13', '3079']) assert.ok(!sent.includes(amount), amount)
    // Nothing is saved by reading.
    assert.equal((await ok('GET', `/api/assets/${etf.id}/breakdown`)).breakdown, null)

    // An upload is read the same way.
    const upload = await fetch(`${base}${url}`, { method: 'POST', headers: { 'content-type': 'application/pdf' }, body: makePdf(SHEET) })
    assert.equal(upload.status, 200)
    assert.equal((await upload.json()).proposal.source, 'Uploaded file')
    assert.equal(requests.length, 2)
  })
})

test('a fact sheet about another fund is refused; with no AI the route says so', () => {
  const documentFetch = async () => ({ bytes: makePdf(SHEET), type: 'application/pdf' })
  return withApp({ providers: providers(), env: AI, aiFetch: scriptedAi([], { matches: false, note: 'This is VFV.' }), documentFetch }, async ({ ok, api }) => {
    const etf = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'VWCE.DE' })).asset
    await ok('PATCH', '/api/profile', { adviser: true })
    const wrong = await api('POST', `/api/assets/${etf.id}/fact-sheet`, { url: 'https://issuer.example/vfv.pdf' })
    assert.equal(wrong.status, 422)
    assert.match(wrong.json.error, /not about VWCE\.DE\. This is VFV\./)
  }).then(() => withApp({ providers: providers(), documentFetch }, async ({ ok, api }) => {
    const etf = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'VWCE.DE' })).asset
    assert.equal((await api('POST', `/api/assets/${etf.id}/fact-sheet`, { url: 'https://issuer.example/vfv.pdf' })).status, 503)
  }))
})

test('a split typed by hand is saved, spread in the allocation, kept in backups and cleared', () => withApp({ providers: providers() }, async ({ ok, api, base, server }) => {
  const account = (await ok('POST', '/api/accounts', { name: 'Broker', currency: 'EUR' })).account
  const etf = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'VWCE.DE' })).asset
  const stock = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'AAPL' })).asset
  await ok('POST', '/api/transactions', { accountId: account.id, assetId: etf.id, type: 'buy', date: '2026-12-01', quantity: 10, price: 90 })
  await server.refreshMarketData()
  const path = `/api/assets/${etf.id}/breakdown`

  assert.equal((await api('PUT', `/api/assets/${stock.id}/breakdown`, { sectors: [{ name: 'Energy', weight: 100 }] })).status, 400)
  assert.equal((await api('PUT', path, { sectors: [{ name: 'Energy', weight: 80 }, { name: 'Utilities', weight: 30 }] })).status, 400)
  assert.equal((await api('PUT', path, { sectors: [{ name: 'Energy', weight: -5 }] })).status, 400)
  assert.equal((await api('PUT', path, {})).status, 400)
  assert.equal((await api('PUT', path, { sectors: [{ name: 'Energy', weight: 50 }], asOf: '31/10/2026' })).status, 400)

  const { breakdown } = await ok('PUT', path, {
    asOf: '2026-10-31', source: 'https://issuer.example/vwce.pdf',
    sectors: [{ name: 'Tech', weight: 40 }, { name: 'information technology', weight: 20 }, { name: 'Banks', weight: 25 }, { name: 'Crypto miners', weight: 5 }],
    countries: [{ name: 'U.S.', weight: 70 }, { name: 'canada', weight: 30 }]
  })
  assert.deepEqual(breakdown.sectors, [{ name: 'Information Technology', weight: 60 }, { name: 'Financials', weight: 25 }, { name: 'Other', weight: 5 }])
  assert.deepEqual(breakdown.countries, [{ name: 'United States', weight: 70 }, { name: 'Canada', weight: 30 }])
  assert.equal(breakdown.asOf, '2026-10-31')

  // 10 units at 100: 600 IT, 250 Financials, 50 Other, 100 Not set.
  const { allocation: split } = await ok('GET', '/api/portfolio/summary')
  assert.deepEqual(split.sector.map((slice) => [slice.label, Math.round(slice.valueBase)]), [['Information Technology', 600], ['Financials', 250], ['Not set', 100], ['Other', 50]])
  assert.deepEqual(split.country.map((slice) => [slice.label, Math.round(slice.valueBase)]), [['United States', 700], ['Canada', 300]])

  const archive = Buffer.from(await (await fetch(`${base}/api/backup`)).arrayBuffer())
  assert.equal((await api('DELETE', path)).status, 204)
  assert.equal((await ok('GET', path)).breakdown, null)
  const restored = await fetch(`${base}/api/backup/restore`, { method: 'POST', headers: { 'content-type': 'application/vnd.wealthai.backup', 'x-wealthai-restore-confirm': 'replace' }, body: archive })
  assert.equal(restored.status, 200)
  assert.equal((await ok('GET', path)).breakdown.sectors.length, 3)
}))
