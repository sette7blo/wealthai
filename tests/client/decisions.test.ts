import assert from 'node:assert/strict'
import test from 'node:test'

import { decisionFacts } from '../../src/client/assets/decisions.js'
import { omahaQuestion, priceText, weightText } from '../../src/client/assets/purchase-review.js'
import { decisionsFor, type Decision } from '../../src/client/shared/decisions-api.js'

const decision = (over: Partial<Decision> = {}): Decision => ({
  id: 1, assetId: 1, date: '2026-12-10', choice: 'buy', reason: 'Good.', quantity: 3, price: 75, priceDate: '2026-12-09', currency: 'USD',
  valueEstimate: 100, marginWanted: 0.25, checklist: null, weight: 0, weightAfter: 0.05, buys: [], ...over
})

test('a buy is offered only the decisions it can have come from', () => {
  const offered = (date: string, over: Partial<Decision> = {}): number => decisionsFor([decision(over)], date).length
  assert.equal(offered('2026-12-10'), 1)
  assert.equal(offered('2026-12-09'), 1)
  assert.equal(offered('2026-12-08'), 0)
  assert.equal(offered('2027-06-11'), 1)
  assert.equal(offered('2027-06-12'), 0)
  assert.equal(offered('2026-12-10', { choice: 'pass' }), 0)
})

test('the question for Omaha holds weights, never units or amounts', () => {
  assert.equal(omahaQuestion('ABC', { weight: 0.031, weightAfter: 0.05 }, ' It lasts. ').includes('My reason: It lasts.'), true)
  assert.match(omahaQuestion('ABC', { weight: 0.031, weightAfter: 0.05 }, ''), /from 3\.1.*% to 5.*% of my portfolio\. What/)
  assert.equal(omahaQuestion('ABC', null, ''), 'I am thinking of buying ABC. What could go wrong, and would you buy it?')
})

test('the price and the weight say what is unknown', () => {
  const known = { price: 75, priceDate: null, currency: 'USD', valueEstimate: 100, marginOfSafety: 0.25, marginWanted: 0.25 }
  assert.match(priceText(known), /25.*% below your value of .*100/)
  assert.match(priceText({ ...known, valueEstimate: null, marginOfSafety: null }), /You have not set your value/)
  assert.equal(priceText({ ...known, price: null }), 'No price is known yet.')
  assert.equal(weightText({ weight: 0, weightAfter: null }), 'You own none now.')
  assert.match(decisionFacts(decision()), /^Price .*75.*, 25.*% below your value of .*100.*, weight 0.*% to 5.*%\./)
  assert.equal(decisionFacts(decision({ price: null, valueEstimate: null, weightAfter: null })), 'No value set.')
})
