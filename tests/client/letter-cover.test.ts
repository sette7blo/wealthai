import assert from 'node:assert/strict'
import test from 'node:test'

import { letterCover } from '../../src/client/overview/letter.js'

const kept = (year: number, writtenOn: string) => ({
  year, writtenOn, through: writtenOn, complete: true,
  record: { portfolio: null, benchmark: null, difference: null, benchmarkSymbol: null, partial: false }
})
const now = new Date('2027-01-20T12:00:00Z')

test('no letter to write or to read has no cover', () => {
  assert.equal(letterCover({ due: null, writing: null, letters: [] }, now), null)
})

test('the latest letter is on the cover, near the top for a month', () => {
  const letters = [kept(2025, '2026-01-04'), kept(2026, '2027-01-02')]
  const cover = letterCover({ due: null, writing: null, letters }, now)
  assert.deepEqual([cover?.year, cover?.action, cover?.earlier, cover?.fresh], [2026, 'Read your letter', [2025], true])
  assert.equal(letterCover({ due: null, writing: null, letters }, new Date('2027-02-03T12:00:00Z'))?.fresh, false)
})

test('a letter due or being written comes before those kept', () => {
  const letters = [kept(2025, '2026-01-04'), kept(2024, '2025-01-04')]
  const due = letterCover({ due: 2026, writing: null, letters }, now)
  assert.deepEqual([due?.year, due?.action, due?.earlier, due?.fresh], [2026, 'Look back on it', [2025, 2024], true])
  const again = letterCover({ due: null, writing: { year: 2025, text: '', elapsedMs: 0 }, letters }, now)
  assert.deepEqual([again?.year, again?.action, again?.earlier, again?.fresh], [2025, 'See it', [2024], true])
})
