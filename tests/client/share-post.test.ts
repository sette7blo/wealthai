import assert from 'node:assert/strict'
import test from 'node:test'

import { cardContent, cardFacts, cashtag, postText } from '../../src/client/assets/share-post.js'
import type { OwnerView } from '../../src/client/shared/owner-api.js'
import type { Asset } from '../../src/client/shared/wealth-api.js'

const year = (periodEnd: string, revenue: number, returnOnEquity = 0.2, debtToEquity = 0.4) => ({ periodEnd, revenue, returnOnEquity, debtToEquity } as OwnerView['figures'] extends infer F ? F extends { years: Array<infer Y> } ? Y : never : never)
const figures = (years: ReturnType<typeof year>[]) => ({ source: 'nasdaq', currency: 'USD', price: 250, years, current: { earningsYield: 0.031, returnOnEquity: 0.25, debtToEquity: 0.5 } } as OwnerView['figures'])
const asset = (fields: Partial<Asset>) => ({ symbol: 'AMZN', name: 'Amazon.com, Inc.', kind: 'stock', currency: 'USD', mer: null, thesis: null, valueEstimate: null, watched: true, ...fields } as Asset)

test('the cashtag is the ticker without its exchange, letters only', () => {
  assert.equal(cashtag('AMZN'), '$AMZN')
  assert.equal(cashtag('BCE.TO'), '$BCE')
  assert.equal(cashtag('vwce.de'), '$VWCE')
  assert.equal(cashtag('BRK-B'), '$BRK')
  assert.equal(cashtag('7203.T'), null)
})

test('a stock shows its yield, the latest year\'s return and debt; years come newest first', () => {
  const view = { price: 250, figures: figures([year('2025-12-31', 148, 0.21, 0.38), year('2024-12-31', 120), year('2023-12-31', 100)]) }
  assert.deepEqual(cardFacts(asset({}), view, null), [
    { label: 'Earnings yield', value: '3.1%' },
    { label: 'Return on equity', value: '21.0%' },
    { label: 'Debt to equity', value: '0.38x' }
  ])
})

test('a fund shows its fee and dividend yield; a coin nothing', () => {
  const view = { price: 50, figures: null }
  // The year under way is partial: the last full year counts, not the payments a year.
  const record = { years: [{ year: 2026, perUnit: 0.5, payments: 1, partial: true }, { year: 2025, perUnit: 1.5, payments: 4, partial: false }] }
  assert.deepEqual(cardFacts(asset({ kind: 'etf', mer: 0.2 }), view, record), [
    { label: 'Fee a year (MER)', value: '0.20%' },
    { label: 'Dividend yield', value: '3.0%' },
    { label: 'Dividends a year', value: '$1.50' }
  ])
  assert.deepEqual(cardFacts(asset({ kind: 'crypto' }), view, record), [])
})

test('your words and your value are left out on request, in the card and the text', () => {
  const view = { price: 252.39, figures: null, marginOfSafety: 0.029 } as OwnerView
  const amzn = asset({ kind: 'other', thesis: 'Scale nobody can copy.', valueEstimate: 260 })
  const all = postText(cardContent(amzn, view, null, { held: false, words: true, value: true }))
  assert.match(all, /^\$AMZN \(Amazon\.com, Inc\.\): why I would buy it\./)
  assert.match(all, /Scale nobody can copy\./)
  assert.match(all, /My value \$260\.00: the price is 2\.9% below it\./)
  assert.match(all, /My notes, not advice\.$/)
  const bare = postText(cardContent(amzn, view, null, { held: true, words: false, value: false }))
  assert.match(bare, /why I own it/)
  assert.doesNotMatch(bare, /Scale|My value/)
})

test('the checklist is on the card only on request, by short names; the text is unchanged', () => {
  const checklist = { passed: 1, tests: [{ key: 'earningsYield', passed: true }, { key: 'returnOnAssets', passed: false }, { key: 'lowDebt', passed: null }] } as OwnerView['checklist']
  const view = { price: 210, figures: null, marginOfSafety: null, checklist } as OwnerView
  const tm = asset({ symbol: 'TM', name: 'Toyota Motor Corporation' })
  const off = cardContent(tm, view, null, { held: true, words: false, value: false })
  assert.equal(off.checklist, null)
  const on = cardContent(tm, view, null, { held: true, words: false, value: false, checklist: true })
  assert.deepEqual(on.checklist, { passed: 1, total: 3, tests: [
    { label: 'Earns more than bonds', passed: true },
    { label: 'Return on assets 7%+', passed: false },
    { label: 'Debt below equity', passed: null }
  ] })
  assert.equal(postText(on), postText(off))
  // No checklist (a fund or coin): nothing to show.
  assert.equal(cardContent(tm, { ...view, checklist: null }, null, { held: true, words: false, value: false, checklist: true }).checklist, null)
})
