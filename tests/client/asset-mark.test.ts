import assert from 'node:assert/strict'
import test from 'node:test'

import { initials } from '../../src/client/shared/asset-mark.js'

test('initials take up to two letters or digits of the symbol', () => {
  assert.equal(initials('VWCE.DE'), 'VW')
  assert.equal(initials('brk-b'), 'BR')
  assert.equal(initials('7203.T'), '72')
  assert.equal(initials('.'), '?')
})
