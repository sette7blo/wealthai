import assert from 'node:assert/strict'
import test from 'node:test'

import { MASK, money, onPrivacyChange, percent, privacyOn, quantity, setPrivacy, tone } from '../../src/client/shared/money.js'

test('amounts format with their currency, signed results get a plus', () => {
  assert.match(money(1234.5, 'EUR'), /1,234\.50/)
  assert.match(money(12.3, 'USD', { signed: true }), /^\+/)
  assert.doesNotMatch(money(-12.3, 'USD', { signed: true }), /^\+/)
  assert.equal(money(null, 'EUR'), '—')
  assert.equal(money(Number.NaN, 'EUR'), '—')
})

test('small unit prices keep their significant digits', () => {
  assert.match(money(0.000412, 'USD', { isPrice: true }), /0\.000412/)
  assert.match(money(166.04, 'EUR', { isPrice: true }), /166\.04/)
})

test('privacy mode hides amounts and units, not prices or percentages', () => {
  let calls = 0
  const stop = onPrivacyChange(() => { calls++ })
  setPrivacy(true)
  try {
    assert.equal(privacyOn(), true)
    assert.equal(money(1000, 'EUR'), MASK)
    assert.equal(quantity(3), MASK)
    assert.match(money(166.04, 'EUR', { isPrice: true }), /166\.04/)
    assert.equal(percent(0.125), '12.5%')
  } finally {
    setPrivacy(false)
    stop()
  }
  assert.equal(calls, 2)
  assert.match(quantity(0.12345678), /0\.12345678/)
})

test('tone treats rounding noise as neutral', () => {
  assert.equal(tone(1), 'gain')
  assert.equal(tone(-1), 'loss')
  assert.equal(tone(0.001), '')
  assert.equal(tone(null), '')
  assert.equal(percent(0.031, { signed: true }), '+3.1%')
})
