// When the units being sold were first held: the day the account last went
// from no units of the asset to some, before the sale. A full sale and a
// later buy start a new holding; other accounts do not count. instruction.md
// 10.4.
import type { Transaction } from '../shared/wealth-api.js'

const ADDS = new Set(['buy', 'transfer_in', 'reward'])
const REMOVES = new Set(['sell', 'transfer_out'])
const EMPTY = 1e-9

// before: the sale's date, and its id when an existing sale is edited, so
// that it and what came after it are left out.
export function heldSince(transactions: Transaction[], accountId: number, assetId: number, before: { date: string, id?: number }): string | null {
  const rows = transactions
    .filter((t) => t.accountId === accountId && t.assetId === assetId && t.id !== before.id && t.date <= before.date)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id)
  let units = 0
  let since: string | null = null
  for (const t of rows) {
    if (ADDS.has(t.type)) {
      if (units <= EMPTY) since = t.date
      units += t.quantity
    } else if (REMOVES.has(t.type)) {
      units -= t.quantity
      if (units <= EMPTY) {
        units = 0
        since = null
      }
    } else if (t.type === 'split') units *= t.quantity
  }
  return units > EMPTY ? since : null
}

// "3 years", "8 months", "less than a month", counted to the sale's date.
export function heldFor(since: string, until: string): string {
  const [y1, m1, d1] = since.split('-').map(Number)
  const [y2, m2, d2] = until.split('-').map(Number)
  const months = (y2 - y1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0)
  if (months < 1) return 'less than a month'
  if (months < 12) return `${months} month${months === 1 ? '' : 's'}`
  const years = Math.floor(months / 12)
  return `${years} year${years === 1 ? '' : 's'}`
}
