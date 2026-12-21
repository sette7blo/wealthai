import assert from 'node:assert/strict'
import test from 'node:test'

import { blocks, maskAmounts, readingLabel, sees, starterQuestions } from '../../src/client/adviser/persona.js'
import { placeFrom } from '../../src/client/adviser/place.js'
import { readEvents } from '../../src/client/shared/adviser-api.js'

test('the focus follows the page: an asset, a filtered account, or the portfolio', () => {
  assert.deepEqual(placeFrom('/assets/4', ''), { page: 'asset', focus: { kind: 'asset', id: 4 } })
  assert.deepEqual(placeFrom('/', '?account=3'), { page: 'overview', focus: { kind: 'account', id: 3 } })
  assert.deepEqual(placeFrom('/income', '?account=2&view=past'), { page: 'income', focus: { kind: 'account', id: 2 } })
  assert.deepEqual(placeFrom('/holdings/', ''), { page: 'holdings', focus: { kind: 'portfolio', id: null } })
  assert.deepEqual(placeFrom('/watchlist', '?account=3'), { page: 'watchlist', focus: { kind: 'portfolio', id: null } })
  assert.deepEqual(placeFrom('/settings', '?account=x'), { page: 'other', focus: { kind: 'portfolio', id: null } })
  assert.deepEqual(placeFrom('/', '?account=-1'), { page: 'overview', focus: { kind: 'portfolio', id: null } })
})

test('starter questions fit the page, at most three, and never ask what to buy or sell', () => {
  const all = [
    starterQuestions('overview', ''), starterQuestions('income', ''), starterQuestions('watchlist', ''),
    starterQuestions('holdings', ''), starterQuestions('results', ''), starterQuestions('activity', ''),
    starterQuestions('asset', 'MFC.TO', 'stock'), starterQuestions('asset', 'VFV.TO', 'etf'), starterQuestions('asset', 'BTC', 'crypto'),
    starterQuestions('overview', 'TFSA')
  ]
  for (const list of all) {
    assert.ok(list.length > 0 && list.length <= 3)
    for (const question of list) assert.doesNotMatch(question, /should I (buy|sell)/i)
  }
  // They ask Omaha to think, not to look up a figure the page shows.
  assert.deepEqual(starterQuestions('asset', 'MFC.TO', 'stock').slice(0, 2), ['Walk the four steps for MFC.TO: where does it stop?', 'Make the case against MFC.TO.'])
  assert.equal(starterQuestions('holdings', '')[0], 'Make the case against my largest holding.')
  assert.match(starterQuestions('overview', 'TFSA')[1], /TFSA/)
  assert.equal(sees(false), 'Omaha sees weights and ratios, not your amounts.')
  assert.equal(readingLabel('business'), 'Reading the business')
  assert.equal(readingLabel('anything'), 'Thinking it over')
})

test('privacy mode hides money in the answer and keeps percentages and dates', () => {
  assert.equal(maskAmounts('You hold CA$19,628.51 and $1,200 in cash.'), 'You hold ••••• and ••••• in cash.')
  assert.equal(maskAmounts('Income of 3,418.20 CAD next year, US$2.5k in fees, €40.'), 'Income of ••••• next year, ••••• in fees, •••••.')
  assert.equal(maskAmounts('HHIS.TO is 30.1% of the portfolio since 2026-12-07.'), 'HHIS.TO is 30.1% of the portfolio since 2026-12-07.')
})

test('answers become paragraphs and lists', () => {
  assert.deepEqual(blocks('First.\n\n- one\n- two\nAfter.'), [
    { kind: 'p', text: 'First.' }, { kind: 'list', items: ['one', 'two'] }, { kind: 'p', text: 'After.' }
  ])
})

test('server-sent events are read as they arrive, the rest waits', () => {
  const first = readEvents('event: tool\ndata: {"name":"portfolio"}\n\nevent: text\ndata: {"text":"Hel')
  assert.deepEqual(first.events, [{ event: 'tool', data: { name: 'portfolio' } }])
  const second = readEvents(`${first.rest}lo"}\n\nevent: done\ndata: {"message":{"id":1}}\n\n`)
  assert.deepEqual(second.events, [{ event: 'text', data: { text: 'Hello' } }, { event: 'done', data: { message: { id: 1 } } }])
  assert.equal(second.rest, '')
  // A keep-alive comment is no event the reader acts on.
  assert.deepEqual(readEvents(': keep-alive\n\n').events, [{ event: 'message', data: null }])
})
