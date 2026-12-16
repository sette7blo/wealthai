import assert from 'node:assert/strict'
import test from 'node:test'

import { cashEntries, monthCash, monthKeys } from '../../src/client/overview/income-months.js'
import type { CalendarEntry } from '../../src/client/shared/income-api.js'
import { resultMonths } from '../../src/client/overview/income-results.js'
import type { ResultDate } from '../../src/client/shared/income-api.js'

const entry = (type: CalendarEntry['type'], date: string, amountBase: number | null, extra: Partial<CalendarEntry> = {}): CalendarEntry =>
  ({ type, date, assetId: 1, symbol: 'VCN.TO', name: null, amount: amountBase, amountBase, ...extra })

test('a span is twelve months, ahead from this month or back to it', () => {
  const ahead = monthKeys('upcoming', '2026-12-11')
  assert.deepEqual([ahead[0], ahead[1], ahead[11], ahead.length], ['2026-12', '2027-01', '2027-11', 12])
  const back = monthKeys('past', '2026-12-11')
  assert.deepEqual([back[0], back[11]], ['2026-01', '2026-12'])
})

test('cash is what was recorded and what is still to be paid on what you hold', () => {
  const entries = [
    entry('received', '2026-12-05', 10),
    entry('pay', '2026-12-06', 10),
    entry('pay', '2026-12-25', 11, { exDate: '2026-12-18' }),
    entry('pay', '2026-12-29', null, { watched: true }),
    entry('ex', '2026-12-18', 11),
    entry('earnings', '2027-01-20', null),
    entry('pay', '2027-01-05', null),
    entry('ex', '2027-02-10', 4, { exDate: undefined }),
    entry('ex', '2027-03-10', 5),
    entry('pay', '2027-03-17', 5, { exDate: '2027-03-10' })
  ]
  const cash = cashEntries(entries, '2026-12-11')
  assert.deepEqual(cash.map((row) => `${row.type} ${row.date}`), ['received 2026-12-05', 'pay 2026-12-25', 'pay 2027-01-05', 'ex 2027-02-10', 'pay 2027-03-17'])
  const months = monthCash(cash, monthKeys('upcoming', '2026-12-11'))
  assert.deepEqual(months[0], { key: '2026-12', received: 10, expected: 11, known: true })
  assert.equal(months[1].known, false)
  assert.deepEqual([months[2].expected, months[3].expected], [4, 5])
  assert.ok(months.slice(4).every((month) => month.received === 0 && month.expected === 0 && month.known))
})

test('results group by month, soonest first, a day by symbol', () => {
  const row = (symbol: string, date: string): ResultDate => ({ assetId: 1, symbol, name: symbol, held: false, date, estimated: false })
  assert.deepEqual(resultMonths([row('TM', '2027-02-05'), row('TRZ', '2026-12-17'), row('AMZN', '2027-02-04'), row('AAPL', '2027-02-04')])
    .map(([key, rows]) => [key, rows.map((entry) => entry.symbol)]), [['2026-12', ['TRZ']], ['2027-02', ['AAPL', 'AMZN', 'TM']]])
})
