// Year by year: the portfolio's time-weighted return next to the benchmark's,
// as the first page of a Berkshire letter does. instruction.md 10.1.
import { el } from '../shared/dom.js'
import { pct } from '../shared/figures.js'
import { shortDate } from '../shared/money.js'
import { getYears, type Years } from '../shared/wealth-api.js'

function table(data: Years): HTMLElement {
  const name = data.benchmark?.symbol ?? 'Benchmark'
  const rows = [...data.years].reverse().map((row) => el('tr', {},
    el('th', { scope: 'row', text: `${row.year}${row.toDate ? ' to date' : row.partial ? ' (part)' : ''}` }),
    el('td', {}, pct(row.portfolio, { signed: true, toned: true })),
    data.benchmark ? el('td', {}, pct(row.benchmark, { signed: true })) : '',
    data.benchmark ? el('td', {}, pct(row.difference, { signed: true, toned: true })) : ''))
  const since = data.since
  return el('table', { class: 'data-table years-table' },
    el('thead', {}, el('tr', {},
      el('th', { scope: 'col', text: 'Year' }),
      el('th', { scope: 'col', text: 'You' }),
      data.benchmark ? el('th', { scope: 'col', text: name }) : '',
      data.benchmark ? el('th', { scope: 'col', text: 'Gap' }) : '')),
    el('tbody', {}, ...rows),
    since ? el('tfoot', {}, el('tr', {},
      el('th', { scope: 'row', text: since.annualised ? 'Yearly, since start' : 'Since the start' }),
      el('td', {}, pct(since.portfolio, { signed: true, toned: true })),
      data.benchmark ? el('td', {}, pct(since.benchmark, { signed: true })) : '',
      data.benchmark ? el('td', {}, pct(since.portfolio !== null && since.benchmark !== null ? since.portfolio - since.benchmark : null, { signed: true, toned: true })) : '')) : '')
}

export function yearsPanel(account: number | null): HTMLElement {
  const panel = el('section', { class: 'panel overview-years', hidden: true })
  getYears(account).then((data) => {
    if (!data.years.length) return
    panel.hidden = false
    const note = data.benchmark
      ? `Time-weighted returns in ${data.currency}, ${data.benchmark.symbol}'s with its dividends reinvested, from ${shortDate(data.since?.from)}. A year the benchmark has no price for at its start shows a dash.`
      : 'Choose a benchmark in Settings, such as an S&P 500 fund, to see each year next to it.'
    panel.replaceChildren(
      el('div', { class: 'panel-head' }, el('h2', { text: 'Year by year' }), data.benchmark ? '' : el('a', { class: 'button button--small button--quiet', href: '/settings', text: 'Choose a benchmark' })),
      el('div', { class: 'years-scroll' }, table(data)),
      el('p', { class: 'field-hint', text: note }))
  }, () => {})
  return panel
}
