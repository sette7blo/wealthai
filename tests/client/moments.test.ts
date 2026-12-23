import assert from 'node:assert/strict'
import test from 'node:test'

import { limitsText, momentQuestion, momentText, type Moment } from '../../src/client/shared/moments-api.js'

const moment = (over: Partial<Moment>): Moment => ({ kind: 'reason', keys: ['x'], assets: [{ id: 1, symbol: 'AAPL', name: 'Apple', currency: 'USD' }], figures: {}, ...over })

test('a card says what happened and against which figure', () => {
  assert.match(momentText(moment({ kind: 'share', figures: { weight: 0.24, limit: 0.2 } })), /is 24% of your portfolio, more than the 20% you set/)
  assert.match(momentText(moment({ kind: 'share', figures: { weight: 0.203, limit: 0.2 } })), /is 20\.3% of/)
  assert.match(momentText(moment({ kind: 'belowValue', figures: { price: 70, limit: 75, value: 100, margin: 0.25, below: 0.3 } })), /30% below the .*100\.00 .*at least 25%/)
  assert.match(momentText(moment({ kind: 'reported', figures: { date: '2026-12-03', valueBefore: true } })), /before that/)
  assert.match(momentText(moment({})), /^has no reason/)
  const two = moment({ assets: [moment({}).assets[0], { id: 2, symbol: 'TM', name: 'Toyota', currency: 'USD' }] })
  assert.match(momentText(two), /^have no reason/)
  // Several assets are not one conversation.
  assert.equal(momentQuestion(two), null)
  assert.ok(momentQuestion(moment({})))
})

test('the limits read as one sentence, or nothing', () => {
  assert.equal(limitsText({ priceBelow: null, priceAbove: null, shareAbove: null }, 'USD'), '')
  assert.match(limitsText({ priceBelow: 150, priceAbove: null, shareAbove: 0.2 }, 'USD'), /below .*150\.00 or above 20% of your portfolio\. $/)
})
