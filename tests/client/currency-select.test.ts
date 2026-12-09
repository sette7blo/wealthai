import assert from 'node:assert/strict'
import test from 'node:test'

import { COIN_CURRENCIES, ECB_CURRENCIES, currencyOptions } from '../../src/client/shared/currency-select.js'

test('currency options are sorted, named, and keep a code in use', () => {
  const options = currencyOptions(['USD', 'CAD'], 'AED')
  assert.deepEqual(options.map(([code]) => code), ['AED', 'CAD', 'USD'])
  assert.match(options[1][1], /^CAD · .+/)
  assert.equal(currencyOptions(['USD', 'USD']).length, 1)
})

test('coins are offered only in currencies CoinGecko prices', () => {
  assert.ok(ECB_CURRENCIES.includes('ISK'))
  assert.ok(!COIN_CURRENCIES.includes('ISK'))
  assert.ok(COIN_CURRENCIES.includes('CAD'))
})
