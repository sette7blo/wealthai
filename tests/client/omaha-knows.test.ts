import assert from 'node:assert/strict'
import test from 'node:test'

import { firstShown, reportEntries } from '../../src/client/assets/omaha-knows.js'

const report = (id: number, periodEnd: string) => ({ id, periodEnd, title: `Report ${id}`, pages: 10, characters: 1, added: '2026-12-23' })

test('a year read and a text kept of the same fiscal year are one line', () => {
  const entries = reportEntries([report(1, '2024-10-31'), report(2, '2026-10-31'), report(3, '2026-10-31')], ['2026-10-31', '2025-10-31'])
  assert.deepEqual(entries.map((entry) => [entry.periodEnd, entry.report?.id ?? null, entry.figures]), [
    ['2026-10-31', 2, true], ['2026-10-31', 3, false], ['2025-10-31', null, true], ['2024-10-31', 1, false]
  ])
  assert.deepEqual(reportEntries([], []), [])
})

test('the button for the rest hides two lines or more', () => {
  assert.equal(firstShown([1, 2, 3, 4, 5]).length, 5)
  assert.equal(firstShown([1, 2, 3, 4, 5, 6]).length, 4)
})
