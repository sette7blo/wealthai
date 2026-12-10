import assert from 'node:assert/strict'
import test from 'node:test'

import { PRICE_ONLY_INDEXES, SP500_TOTAL_RETURN, benchmarkName } from '../../src/client/shared/benchmark-name.js'

test('the S&P 500 total return index is named S&P 500; other benchmarks keep their symbol', () => {
  assert.equal(benchmarkName({ symbol: SP500_TOTAL_RETURN }), 'S&P 500')
  assert.equal(benchmarkName({ symbol: 'VFV.TO' }), 'VFV.TO')
  // The price index is not the same yardstick, so it is not given the name.
  assert.equal(benchmarkName({ symbol: '^GSPC' }), '^GSPC')
  assert.ok(PRICE_ONLY_INDEXES.has('^GSPC') && PRICE_ONLY_INDEXES.has('^SPX') && !PRICE_ONLY_INDEXES.has(SP500_TOTAL_RETURN))
})
