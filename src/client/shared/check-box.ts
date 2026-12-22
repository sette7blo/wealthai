// A test's result as on a marked school test: a green check in a box for
// passed, an X for failed, a dash for unknown; and the figure it used.
import { el, icon } from './dom.js'
import { percent } from './money.js'
import type { CheckTest } from './owner-api.js'

const times = (value: number): string => `${value.toFixed(2)}x`
const DASH = ['M7 12h10']
const CROSS = ['M7 7l10 10', 'M17 7L7 17']
const CHECK = ['M19 7L10 17l-5-5']

export const resultWord = (passed: boolean | null): string => (passed === true ? 'Passed' : passed === false ? 'Failed' : 'Unknown')

export function checkBox(passed: boolean | null, title?: string): HTMLElement {
  const kind = passed === true ? 'pass' : passed === false ? 'fail' : 'unknown'
  const mark = icon(passed === true ? CHECK : passed === false ? CROSS : DASH, 14)
  mark.setAttribute('aria-hidden', 'true')
  return el('span', { class: `check-box check-box--${kind}`, ...(title ? { title } : {}) }, mark, el('span', { class: 'visually-hidden', text: `${title ?? resultWord(passed)}. ` }))
}

const UNKNOWN: Record<NonNullable<CheckTest['reason']>, string> = {
  bond: 'Treasury yield not known yet',
  equity: 'Not meaningful: equity below zero',
  financial: 'Not for banks and insurers',
  figures: 'Not enough figures',
  value: 'Set your value to test it'
}

// The figure a test used, or why it is unknown.
export function checkFigure(test: CheckTest): string {
  // Equity below zero, after buybacks: return on equity means nothing, and
  // debt is judged on interest cover alone.
  if (test.owing) return test.key === 'debt' ? (test.cover === null || test.cover === undefined ? 'Equity below zero, interest cover unknown' : `Equity below zero, interest covered ${test.cover.toFixed(1)}x`) : UNKNOWN.equity
  // No debt figure in a year with its balance sheet: interest cover judges it.
  if (test.unreported) return `No debt reported, interest covered ${(test.cover ?? 0).toFixed(1)}x`
  const value = test.value ?? null
  if (value === null) return UNKNOWN[test.reason ?? 'figures']
  switch (test.key) {
    case 'earningsYield':
    case 'ownerEarningsYield': return test.against === null || test.against === undefined ? percent(value) : `${percent(value)} vs ${percent(test.against)}`
    // The cover only matters between 0.5 and 1.5.
    case 'debt': return value < 0.5 || value > 1.5 ? times(value) : test.cover === null || test.cover === undefined ? `${times(value)}, interest cover unknown` : `${times(value)}, interest covered ${test.cover.toFixed(1)}x`
    case 'returnOnEquity':
    case 'returnOnCapital': return test.years ? `lowest ${percent(value)}, average ${percent(test.average ?? null)}` : `${percent(value)} today`
    case 'profitable': return `${value} of ${test.years} years`
    case 'belowValue': return `${marginFigure(value, test.wanted)}${test.review ? '; check your value' : ''}`
  }
}

export const wholePercent = (value: number): string => `${Math.round(value * 100)}%`

// How far the price is from the owner's value, beside the margin they want.
function marginFigure(value: number, wanted: number | undefined): string {
  const measured = value > 0 ? `${percent(value)} below your value` : value < 0 ? `${percent(-value)} above your value` : 'At your value'
  return wanted === undefined ? measured : `${measured}; you want ${wholePercent(wanted)}${value > 0 ? '' : ' below'}`
}

