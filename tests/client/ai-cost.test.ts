import assert from 'node:assert/strict'
import test from 'node:test'

import { monthLines, tokens, usageLine, usd } from '../../src/client/shared/ai-cost.js'

test('what an answer cost, in a few words', () => {
  const usage = { requests: 3, searches: 2, input: 40000, output: 2100, costUsd: 0.084, complete: true }
  assert.equal(usageLine(usage), 'US$0.08, 42k tokens, 2 web searches')
  assert.equal(usageLine({ ...usage, searches: 1, complete: false }), 'At least US$0.08, 42k tokens, 1 web search')
  assert.equal(usageLine({ ...usage, searches: 0, costUsd: null }), '42k tokens')
  assert.equal(usd(0.004), 'less than US$0.01')
  assert.equal(usd(0), 'US$0.00')
  assert.deepEqual([tokens(999), tokens(999_499), tokens(999_500)], ['999 tokens', '999k tokens', '1.0M tokens'])
})

test('a month by what it was for', () => {
  const row = (purpose: string, costUsd: number | null) => ({ purpose, requests: 1, unknown: 0, input: 1000, output: 0, costUsd })
  const month = { month: '2026-12', requests: 3, unknown: 1, input: 2000, output: 0, costUsd: 1.5, purposes: [row('search', 1), row('answer', 0.5)] }
  assert.deepEqual(monthLines(month, 'This month'), ['This month: US$1.50 (web searches US$1.00, answers US$0.50).', '1 request was stopped or gave no cost, and is not in it.'])
  assert.deepEqual(monthLines({ ...month, requests: 0 }, 'Last month'), ['Last month: nothing yet.'])
})
