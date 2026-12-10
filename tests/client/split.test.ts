import assert from 'node:assert/strict'
import test from 'node:test'

import { cleanRows, isStale, sourceLabel, total, totalWarning } from '../../src/client/assets/split.js'

test('a split that does not add up to 100% within a point is flagged', () => {
  assert.equal(totalWarning([{ name: 'Energy', weight: 60 }, { name: 'Utilities', weight: 39.5 }]), null)
  assert.equal(totalWarning([{ name: 'Energy', weight: 60 }, { name: 'Utilities', weight: 40.8 }]), null)
  assert.equal(totalWarning([{ name: 'Energy', weight: 60 }, { name: 'Utilities', weight: 30 }]), 'Adds up to 90%. The other 10% will show as Not set.')
  assert.match(totalWarning([{ name: 'Energy', weight: 60 }, { name: 'Utilities', weight: 41.5 }]) ?? '', /101.5%, more than 100%/)
  // Empty rows count for nothing; no rows, no warning.
  assert.equal(totalWarning([{ name: '', weight: 50 }, { name: 'Energy', weight: 0 }]), null)
  assert.equal(total([{ name: 'A', weight: 0.1 }, { name: 'B', weight: 0.2 }]), 0.3)
})

test('a fact sheet older than a year is stale', () => {
  assert.equal(isStale('2025-12-09', '2026-12-09'), false)
  assert.equal(isStale('2025-12-08', '2026-12-09'), true)
  assert.equal(isStale(null, '2026-12-09'), false)
})

test('rows are trimmed, and empty or zero rows dropped before saving', () => {
  assert.deepEqual(cleanRows([{ name: ' Canada ', weight: 30 }, { name: '', weight: 5 }, { name: 'Peru', weight: 0 }, { name: 'Chile', weight: Number.NaN }]), [{ name: 'Canada', weight: 30 }])
})

test('a link shows as its site; other sources as written', () => {
  assert.equal(sourceLabel('https://www.harvestportfolios.com/wp-content/x.pdf'), 'harvestportfolios.com')
  assert.equal(sourceLabel('Uploaded PDF'), 'Uploaded PDF')
  assert.equal(sourceLabel(null), null)
})
