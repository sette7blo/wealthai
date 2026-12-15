import assert from 'node:assert/strict'
import test from 'node:test'

import { cardContent, cardFacts, cashtag, postText } from '../../src/client/assets/share-post.js'
import { funnelStop, funnelText, type CheckKey, type Checklist, type OwnerView } from '../../src/client/shared/owner-api.js'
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

test('a stock shows its record over the years shown, newest first', () => {
  const y = (periodEnd: string, returnOnEquity: number | null, debtToEquity: number | null, netIncome: number | null, normalizedIncome: number | null = null) => ({ periodEnd, revenue: 100, returnOnEquity, debtToEquity, netIncome, normalizedIncome }) as unknown as ReturnType<typeof year>
  const record = figures([y('2025-12-31', 0.12, 0.38, 50), y('2024-12-31', 0.1, 0.4, -5, 8), y('2023-12-31', 0.08, 0.5, -20)])
  record!.current.ownerEarningsYield = 0.018
  assert.deepEqual(cardFacts(asset({}), { price: 250, figures: record }, null), [
    { label: 'Earnings yield', value: '3.1%', sub: 'owner earnings 1.8%' },
    { label: 'Return on equity', value: '10.0%', sub: '3-year average' },
    { label: 'Debt to equity', value: '0.38x' },
    // Before one-time items when the year has it: 2024 made money.
    { label: 'Profitable', value: '2 of 3 years' }
  ])
  // Without owner earnings, no line under the yield; one year, no average and no count.
  const one = figures([y('2025-12-31', 0.21, 0.38, 50)])
  one!.current.ownerEarningsYield = null
  assert.deepEqual(cardFacts(asset({}), { price: 250, figures: one }, null), [
    { label: 'Earnings yield', value: '3.1%' },
    { label: 'Return on equity', value: '21.0%' },
    { label: 'Debt to equity', value: '0.38x' }
  ])
  // No years: today's figures.
  const none = figures([])
  none!.current.ownerEarningsYield = null
  assert.deepEqual(cardFacts(asset({}), { price: 250, figures: none }, null), [
    { label: 'Earnings yield', value: '3.1%' },
    { label: 'Return on equity', value: '25.0%' },
    { label: 'Debt to equity', value: '0.50x' }
  ])
  const text = postText(cardContent(asset({}), { price: 250, figures: record, marginOfSafety: null, checklist: null } as unknown as OwnerView, null, { held: true, words: false, value: false }))
  assert.match(text, /Earnings yield 3\.1% \(owner earnings 1\.8%\)\. Return on equity 10\.0% \(3-year average\)\. Debt to equity 0\.38x\. Profitable 2 of 3 years\./)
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

test('the checklist is on the card only on request, as the funnel\'s stages; the text is unchanged', () => {
  const checklist = { stages: [
    { key: 'business', passed: true, tests: [{ key: 'returnOnEquity', passed: true }, { key: 'debt', passed: true }] },
    { key: 'price', passed: false, tests: [{ key: 'earningsYield', passed: false }, { key: 'belowValue', passed: null }] }
  ] } as OwnerView['checklist']
  const view = { price: 210, figures: null, marginOfSafety: null, checklist } as OwnerView
  const tm = asset({ symbol: 'TM', name: 'Toyota Motor Corporation' })
  const off = cardContent(tm, view, null, { held: true, words: false, value: false })
  assert.equal(off.checklist, null)
  const on = cardContent(tm, view, null, { held: true, words: false, value: false, checklist: true })
  assert.deepEqual(on.checklist, { heading: 'Business passes, price does not', stages: [
    { label: 'Business', passed: true, tests: [{ label: 'Return on equity 15%+', passed: true }, { label: 'Debt it can carry', passed: true }] },
    { label: 'Price', passed: false, tests: [{ label: 'Earns more than bonds', passed: false }, { label: 'Below my value', passed: null }] }
  ] })
  assert.equal(postText(on), postText(off))
  // No checklist (a fund or coin): nothing to show.
  assert.equal(cardContent(tm, { ...view, checklist: null }, null, { held: true, words: false, value: false, checklist: true }).checklist, null)
})

test('the funnel reads as how far it gets and where it stops', () => {
  const list = (business: boolean | null, price: boolean | null, tests: Array<{ key: CheckKey, passed: boolean | null, reason?: 'financial' }> = []): Checklist => ({ stages: [
    { key: 'business', passed: business, tests: business === true ? [] : tests },
    { key: 'price', passed: price, tests: business === true ? tests : [] }
  ] })
  assert.deepEqual([funnelText(list(true, true)), funnelStop(list(true, true))], ['Business and price pass', null])
  assert.deepEqual([funnelText(list(true, false, [{ key: 'earningsYield', passed: true }, { key: 'belowValue', passed: false }])), funnelStop(list(true, false, [{ key: 'earningsYield', passed: true }, { key: 'belowValue', passed: false }]))], ['Business passes, price does not', 'Below your value'])
  assert.equal(funnelText(list(true, null)), 'Business passes, price unknown')
  assert.deepEqual([funnelText(list(false, true, [{ key: 'returnOnEquity', passed: false }])), funnelStop(list(false, true, [{ key: 'returnOnEquity', passed: false }]))], ['Business does not pass', 'Return on equity 15%+'])
  // Unknown: how many, a test not judged for a bank left out.
  const unknown = list(null, true, [{ key: 'returnOnEquity', passed: true }, { key: 'returnOnCapital', passed: null, reason: 'financial' }, { key: 'profitable', passed: null }])
  assert.deepEqual([funnelText(unknown), funnelStop(unknown)], ['Business unknown', '1 unknown'])
})
