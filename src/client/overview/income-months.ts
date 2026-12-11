// The Income tab's cash by month: the dividends recorded and the payments
// still to come on what you hold, a bar per month for the 12 months of the
// span, each opening its month in the list below. instruction.md 10.8.
import { el } from '../shared/dom.js'
import { money } from '../shared/money.js'
import type { CalendarEntry } from '../shared/income-api.js'

export type Span = 'upcoming' | 'past'

export interface MonthCash {
  key: string
  received: number
  expected: number
  // False when an amount could not be converted: the total is unknown.
  known: boolean
}

// Cash rows: dividends you recorded, and payments to come on units you hold;
// a coming dividend whose pay date is not known yet counts on its ex-date.
// A past payment is either recorded or waiting in Dividends to record.
export function cashEntries(entries: CalendarEntry[], today: string): CalendarEntry[] {
  const coming = (entry: CalendarEntry): boolean => !entry.watched && entry.date > today
  const paid = new Set(entries.filter((entry) => entry.type === 'pay').map((entry) => `${entry.assetId}|${entry.exDate}`))
  return entries.filter((entry) => entry.type === 'received' ||
    (entry.type === 'pay' && coming(entry)) ||
    (entry.type === 'ex' && coming(entry) && entry.amount !== null && entry.amount !== undefined && !paid.has(`${entry.assetId}|${entry.date}`)))
}

// The 12 months of a span, as YYYY-MM: this month and the 11 after it, or the
// 11 before it and this month.
export function monthKeys(span: Span, today: string): string[] {
  const [year, month] = today.split('-').map(Number)
  const first = span === 'upcoming' ? 0 : -11
  return Array.from({ length: 12 }, (_, index) => {
    const date = new Date(Date.UTC(year, month - 1 + first + index, 1))
    return date.toISOString().slice(0, 7)
  })
}

export function monthCash(cash: CalendarEntry[], keys: string[]): MonthCash[] {
  const months = new Map(keys.map((key) => [key, { key, received: 0, expected: 0, known: true }]))
  for (const entry of cash) {
    const month = months.get(entry.date.slice(0, 7))
    if (!month) continue
    if (entry.amountBase === null || entry.amountBase === undefined) month.known = false
    else if (entry.type === 'received') month.received += entry.amountBase
    else month.expected += entry.amountBase
  }
  return [...months.values()]
}

export const monthName = (key: string, style: 'long' | 'short' = 'long'): string =>
  new Date(`${key}-15T12:00:00Z`).toLocaleDateString(undefined, style === 'long' ? { month: 'long', year: 'numeric', timeZone: 'UTC' } : { month: 'narrow', timeZone: 'UTC' })

// The bars, tallest month full height; received solid, to come dashed.
export function monthBars(months: MonthCash[], currency: string, onPick: (key: string) => void): HTMLElement {
  const highest = Math.max(...months.map((month) => month.received + month.expected), 0)
  const bars = months.map((month) => {
    const value = month.received + month.expected
    const part = (kind: 'received' | 'expected', amount: number): HTMLElement | '' => {
      if (amount <= 0) return ''
      const block = el('span', { class: `month-bar-part month-bar-part--${kind}` })
      block.style.height = `${(amount / highest) * 100}%`
      return block
    }
    const parts = [month.received > 0 ? `${money(month.received, currency)} received` : '', month.expected > 0 ? `${money(month.expected, currency)} expected` : ''].filter(Boolean)
    const bar = el('button', { type: 'button', class: 'month-bar', 'aria-label': `${monthName(month.key)}: ${parts.join(', ') || 'nothing'}`, disabled: value <= 0 },
      el('span', { class: 'month-bar-track' }, part('expected', month.expected), part('received', month.received)),
      el('span', { class: 'month-bar-name', 'aria-hidden': 'true', text: monthName(month.key, 'short') }))
    bar.addEventListener('click', () => onPick(month.key))
    return bar
  })
  const both = months.some((month) => month.received > 0) && months.some((month) => month.expected > 0)
  return el('div', { class: 'month-strip' },
    el('div', { class: 'month-bars' }, ...bars),
    both
      ? el('p', { class: 'month-strip-key' },
        el('span', {}, el('span', { class: 'month-swatch month-swatch--received' }), 'Received'),
        el('span', {}, el('span', { class: 'month-swatch month-swatch--expected' }), 'Expected'))
      : '')
}
