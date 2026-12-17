import assert from 'node:assert/strict'
import test from 'node:test'

import { FIELD_COUNT, fromMillions, toMillions } from '../../src/client/assets/report-year.js'

test('report figures are typed in millions and kept in full units', () => {
  assert.equal(toMillions(3_398_503_000), '3398.503')
  assert.equal(toMillions(-60_000), '-0.06')
  assert.equal(toMillions(undefined), '')
  assert.equal(fromMillions('3,398.503'), 3_398_503_000)
  assert.equal(fromMillions(' -0.06 '), -60_000)
  assert.equal(fromMillions(''), undefined)
  assert.equal(fromMillions('n/a'), undefined)
  // Every field the server keeps can be checked.
  assert.equal(FIELD_COUNT, 19)
})
