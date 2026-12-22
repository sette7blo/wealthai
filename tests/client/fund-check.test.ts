import assert from 'node:assert/strict'
import test from 'node:test'

import { againstText, payoutText } from '../../src/client/assets/fund-check.js'
import { partsText } from '../../src/client/overview/income-page.js'

test('a payout reads against the price it came with', () => {
  assert.match(payoutText({ passed: false, paid: 0.4, priceChange: -0.2, undone: 0.5 }), /^paid 40.*%, price .20.*%; the fall undid 50.*% of what it paid$/)
  assert.match(payoutText({ passed: false, paid: 0.1, priceChange: -0.2, undone: 2 }), /the fall undid all it paid$/)
  assert.match(payoutText({ passed: true, paid: 0.4, priceChange: 0.2, undone: 0 }), /^paid 40.*%, price \+20.*%$/)
  assert.equal(payoutText({ passed: null, reason: 'none' }), 'It paid nothing')
})

test('the return says what it is measured against, or why it is not', () => {
  assert.match(againstText({ against: { passed: true, value: 0.12, benchmark: 0.1 } }), /^12.*% a year vs 10.*%$/)
  assert.match(againstText({ against: { passed: null, reason: 'none', value: 0.12 } }), /no benchmark chosen$/)
  assert.equal(againstText({ against: { passed: null, reason: 'short' } }), 'Needs a year of prices')
})

test('income names its two sources only when there are two', () => {
  assert.match(partsText(100, 50, 'CAD'), /100.* from companies, .*50.* from funds$/)
  assert.equal(partsText(100, 0, 'CAD'), '')
  assert.equal(partsText(null, 50, 'CAD'), '')
})
