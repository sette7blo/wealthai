import assert from 'node:assert/strict'
import test from 'node:test'

import { titleFrom } from '../../src/client/assets/kept-reports.js'

test('a file name is a start for a title', () => {
  assert.equal(titleFrom('ctc-annual_report--2025.PDF'), 'Ctc annual report 2025')
  assert.equal(titleFrom('.pdf'), 'Annual report')
})
