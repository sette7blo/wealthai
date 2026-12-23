// The figures of a comparison, by group: the page shows them all, a shared
// card some (compare-card.ts). instruction.md 10.12.
import type { ComparedCompany, Spread } from '../shared/compare-api.js'
import { money, percent } from '../shared/money.js'

export interface Row {
  key: string
  label: string
  hint: string
  value: (company: ComparedCompany) => number | null
  text: (company: ComparedCompany) => string
  sub?: (company: ComparedCompany) => string | null
  better?: 'high' | 'low'
}

const times = (value: number | null, digits = 2): string => (value === null ? '—' : `${value.toFixed(digits)}x`)
type SpreadKey = 'returnOnEquity' | 'returnOnCapital' | 'grossMargin' | 'netMargin'

export function groups(shared: number): Array<[string, Row[]]> {
  // The average, with the lowest year under it, and how many years it is
  // from when that is fewer than the rest.
  const spread = (label: string, key: SpreadKey, hint: string): Row => ({
    key, label, hint, better: 'high',
    value: (c) => c[key]?.average ?? null,
    text: (c) => percent(c[key]?.average),
    sub: (c) => {
      const s: Spread | null = c[key]
      return !s ? null : s.years < 2 ? (shared > 1 ? '1 year' : null) : `lowest ${percent(s.lowest)}${s.years < shared ? `, ${s.years} years` : ''}`
    }
  })
  const plain = (label: string, key: 'revenueGrowth' | 'earningsGrowth' | 'earningsYield' | 'ownerEarningsYield', hint: string): Row => ({ key, label, hint, better: 'high', value: (c) => c[key], text: (c) => percent(c[key]) })
  return [
    ['The business', [
      spread('Return on equity', 'returnOnEquity', 'Net income over the owners\' equity, on average over these years, and in the lowest'),
      spread('Return on invested capital', 'returnOnCapital', 'Operating earnings less tax over debt plus equity. Not for banks and insurers, which work by borrowing'),
      spread('Gross margin', 'grossMargin', 'Gross profit over revenue; it says most between close rivals. Not for banks and insurers'),
      spread('Net margin', 'netMargin', 'Net income over revenue; it says most between close rivals. Not for banks and insurers, whose revenue moves with their investments'),
      plain('Revenue growth a year', 'revenueGrowth', 'From the first of these years to the last, in the company\'s own currency. Not for banks and insurers'),
      plain('Earnings growth a year', 'earningsGrowth', 'Net income, before one-time items when known, from the first of these years to the last. Unknown when either was a loss'),
      { key: 'retainedEarnings', label: 'Return on retained earnings', hint: 'How much yearly earnings per share grew for each dollar per share the company kept. It needs three years', better: 'high', value: (c) => c.retainedEarnings, text: (c) => percent(c.retainedEarnings) },
      { key: 'debtToEquity', label: 'Debt to equity', hint: 'At the end of the last of these years. Not for banks and insurers', better: 'low', value: (c) => c.debtToEquity, text: (c) => times(c.debtToEquity) },
      { key: 'interestCover', label: 'Interest cover', hint: 'Operating earnings over interest, in the last of these years', better: 'high', value: (c) => c.interestCover, text: (c) => times(c.interestCover, 1) }
    ]],
    ['The price', [
      { key: 'price', label: 'Price', hint: 'The latest close, in the currency it trades in', value: () => null, text: (c) => money(c.price, c.currency, { isPrice: true }) },
      { key: 'priceEarnings', label: 'Price to earnings', hint: 'How many years of today\'s profit the price pays for', better: 'low', value: (c) => c.priceEarnings, text: (c) => (c.priceEarnings === null ? '—' : c.priceEarnings.toFixed(1)) },
      plain('Earnings yield', 'earningsYield', 'A year of earnings per share over the price'),
      plain('Owner earnings yield', 'ownerEarningsYield', 'A year of estimated owner earnings per share over the price'),
      {
        key: 'marginOfSafety', label: 'Below your value', hint: 'How far the price is below what you think a share is worth', better: 'high',
        value: (c) => c.marginOfSafety,
        text: (c) => (c.marginOfSafety === null ? 'No value set' : c.marginOfSafety >= 0 ? percent(c.marginOfSafety) : `${percent(-c.marginOfSafety)} above`),
        sub: (c) => (c.valueEstimate === null ? null : `${money(c.valueEstimate, c.currency, { isPrice: true })}${c.valueReview ? ', check it' : ''}`)
      }
    ]]
  ]
}
