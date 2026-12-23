import assert from 'node:assert/strict'
import test from 'node:test'

import { nextYear, titleFrom } from '../../src/client/assets/kept-reports.js'

test('a file name is a start for a title', () => {
  assert.equal(titleFrom('ctc-annual_report--2025.PDF'), 'Ctc annual report 2025')
  assert.equal(titleFrom('.pdf'), 'Annual report')
})

test('the fiscal year offered is the one after the newest known, once it has ended', () => {
  assert.equal(nextYear('2025-10-31', '2026-12-23'), '2026-10-31')
  assert.equal(nextYear('2025-12-31', '2026-12-23'), '2025-12-31')
  assert.equal(nextYear('2024-02-29', '2026-12-23'), '2025-02-28')
  assert.equal(nextYear(null, '2026-12-23'), '')
})
