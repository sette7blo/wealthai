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

// Cash rows: dividends you recorded, and payments to come on units you hold.
// A past payment is either recorded or waiting in Dividends to record.
export function cashEntries(entries: CalendarEntry[], today: string): CalendarEntry[] {
  return entries.filter((entry) => entry.type === 'received' || (entry.type === 'pay' && !entry.watched && entry.date > today))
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

const total = (month: MonthCash): number | null => month.known ? month.received + month.expected : null

export function monthStrip(months: MonthCash[], currency: string, span: Span, onPick: (key: string) => void): HTMLElement {
  const sum = months.every((month) => month.known) ? months.reduce((acc, month) => acc + month.received + month.expected, 0) : null
  const highest = Math.max(...months.map((month) => month.received + month.expected), 0)
  const caption = span === 'upcoming' ? 'Next 12 months' : 'Past 12 months'
  const label = el('span', { class: 'month-strip-label' })
  const show = (text: string, value: number | null): void => {
    label.replaceChildren(text, ' ', el('strong', { class: 'num', text: money(value, currency) }))
  }
  show(caption, sum)
  const bars = months.map((month) => {
    const value = month.received + month.expected
    const part = (kind: 'received' | 'expected', amount: number): HTMLElement | '' => {
      if (amount <= 0) return ''
      const block = el('span', { class: `month-bar-part month-bar-part--${kind}` })
      block.style.height = `${(amount / highest) * 100}%`
      return block
    }
    const describe = `${monthName(month.key)}: ${month.received > 0 ? `${money(month.received, currency)} received` : ''}${month.received > 0 && month.expected > 0 ? ', ' : ''}${month.expected > 0 ? `${money(month.expected, currency)} expected` : ''}${value > 0 ? '' : 'nothing'}`
    const bar = el('button', { type: 'button', class: 'month-bar', 'aria-label': describe, disabled: value <= 0 },
      el('span', { class: 'month-bar-track' },
        part('expected', month.expected), part('received', month.received)),
      el('span', { class: 'month-bar-name', 'aria-hidden': 'true', text: monthName(month.key, 'short') }))
    const focus = (): void => show(`${monthName(month.key)}:`, total(month))
    bar.addEventListener('pointerenter', focus)
    bar.addEventListener('focus', focus)
    bar.addEventListener('pointerleave', () => show(caption, sum))
    bar.addEventListener('blur', () => show(caption, sum))
    bar.addEventListener('click', () => onPick(month.key))
    return bar
  })
  const hasReceived = months.some((month) => month.received > 0)
  const hasExpected = months.some((month) => month.expected > 0)
  return el('section', { class: 'panel month-strip' },
    el('div', { class: 'panel-head' }, el('h2', { text: 'Income by month' }), label),
    el('div', { class: 'month-bars' }, ...bars),
    hasReceived && hasExpected
      ? el('p', { class: 'month-strip-key' },
        el('span', {}, el('span', { class: 'month-swatch month-swatch--received' }), 'Received'),
        el('span', {}, el('span', { class: 'month-swatch month-swatch--expected' }), 'Expected'))
      : '')
}
