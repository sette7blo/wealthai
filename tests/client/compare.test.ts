import assert from 'node:assert/strict'
import test from 'node:test'

import { bestOf, chosenAssets, yearsText } from '../../src/client/shared/compare-api.js'

test('the address names at most four companies, each once', () => {
  assert.deepEqual(chosenAssets('3,8,3,x,-1,4,5,6'), [3, 8, 4, 5])
  assert.deepEqual(chosenAssets(null), [])
})

test('the best is bold only among two or more that differ', () => {
  assert.deepEqual(bestOf([1, 3, null], 'high'), [false, true, false])
  assert.deepEqual(bestOf([1, 3, null], 'low'), [true, false, false])
  assert.deepEqual(bestOf([2, 2], 'high'), [false, false])
  assert.deepEqual(bestOf([2, null], 'high'), [false, false])
})

test('the years compared are said', () => {
  assert.match(yearsText([2022, 2023, 2024]), /2022 to 2024/)
  assert.match(yearsText([2024]), /fiscal 2024, the only/)
  assert.match(yearsText([]), /no fiscal year in common/)
})
