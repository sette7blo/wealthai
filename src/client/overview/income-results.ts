// Results: the coming earnings dates of the stocks held and watched, by month,
// soonest first, each opening its page; then the ones without a date and why.
// instruction.md 10.8.
import { el } from '../shared/dom.js'
import type { IncomeResults, ResultDate, UndatedResult } from '../shared/income-api.js'
import { monthName } from './income-months.js'

const weekday = (date: string): string => new Date(`${date}T12:00:00Z`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })

// The dates grouped by month ("2027-02"), in order.
export function resultMonths(rows: ResultDate[]): Array<[string, ResultDate[]]> {
  const months = new Map<string, ResultDate[]>()
  for (const row of [...rows].sort((a, b) => a.date.localeCompare(b.date) || a.symbol.localeCompare(b.symbol))) {
    const key = row.date.slice(0, 7)
    if (!months.has(key)) months.set(key, [])
    months.get(key)!.push(row)
  }
  return [...months]
}

function resultRow(row: ResultDate): HTMLElement {
  return el('li', { class: 'calendar-row' },
    el('span', { class: 'calendar-date num', text: weekday(row.date) }),
    el('span', { class: 'asset-cell' },
      el('a', { href: `/assets/${row.assetId}`, text: row.symbol }),
      el('small', { text: row.name })),
    el('span', { class: 'result-tags' },
      el('span', { text: row.held ? 'Held' : 'Watched' }),
      row.estimated ? el('small', { text: 'estimated', title: 'Estimated by Nasdaq\'s data vendor from the company\'s past dates; the company has not set it yet' }) : ''))
}

function undatedLine(label: string, list: UndatedResult[]): HTMLElement | '' {
  if (!list.length) return ''
  const links = list.flatMap((row, i) => [i ? ', ' : '', el('a', { href: `/assets/${row.assetId}`, text: row.symbol })])
  return el('p', { class: 'field-hint' }, `${label}: `, ...links, '.')
}

export function resultsPanel(data: IncomeResults): HTMLElement {
  const months = resultMonths(data.rows)
  return el('section', { class: 'panel income-results' },
    el('div', { class: 'panel-head' }, el('h2', { text: 'Coming results' })),
    ...(months.length
      ? months.map(([key, rows]) => el('section', { class: 'calendar-month' },
        el('div', { class: 'calendar-month-head' }, el('h3', { text: monthName(key) })),
        el('ul', { class: 'calendar-rows' }, ...rows.map(resultRow))))
      : [el('p', { class: 'income-year-empty', text: data.undated.length ? 'No results dates known yet.' : 'Hold or watch a stock to see when it reports.' })]),
    undatedLine('No date yet, not announced', data.undated.filter((row) => row.reason === 'notAnnounced')),
    undatedLine('No source for their dates (over the counter, or listed outside the US and Canada)', data.undated.filter((row) => row.reason === 'noSource')))
}
