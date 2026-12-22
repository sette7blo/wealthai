import assert from 'node:assert/strict'
import test from 'node:test'

import { entryText, reviewText } from '../../src/client/assets/value-history.js'
import { checkFigure } from '../../src/client/shared/check-box.js'

test('each reason to check a value is said with its day', () => {
  assert.match(reviewText({ reason: 'results', date: '2026-11-01', valuedOn: '2026-06-10' }), /reported results on .*2026, after your value of/)
  assert.match(reviewText({ reason: 'year', date: '2026-09-30', valuedOn: '2026-06-10' }), /A fiscal year ended on/)
  assert.match(reviewText({ reason: 'age', date: null, valuedOn: '2025-06-10' }), /more than a year ago/)
})

test('an earlier value reads with the price of its day', () => {
  assert.match(entryText({ date: '2026-01-01', action: 'set', value: 100, price: 75, currency: 'USD' }), /^Set to .*100.*, price .*75.* \(25.*% below\)$/)
  assert.match(entryText({ date: '2026-01-01', action: 'confirmed', value: 100, price: null, currency: 'USD' }), /^Kept at .*100/)
  assert.match(entryText({ date: '2026-01-01', action: 'removed', value: null, price: 75, currency: 'USD' }), /^Removed, price .*75[.0]*$/)
})

test('the price test says to check an old value', () => {
  assert.match(checkFigure({ key: 'belowValue', passed: true, value: 0.3, wanted: 0.25, review: true }), /30.*% below your value; you want 25%; check your value$/)
})
