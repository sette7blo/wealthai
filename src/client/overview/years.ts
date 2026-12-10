// Year by year: the portfolio's time-weighted return next to the benchmark's,
// as the first page of a Berkshire letter does. The last five years show
// unless all are asked for. instruction.md 10.1.
import { benchmarkName } from '../shared/benchmark-name.js'
import { el } from '../shared/dom.js'
import { pct } from '../shared/figures.js'
import { shortDate } from '../shared/money.js'
import { shareImage } from '../shared/share-image.js'
import { getHistory, type Years } from '../shared/wealth-api.js'
import { recordImage } from './record-image.js'

const SHOWN = 5
let showAll = false

function table(data: Years): HTMLElement {
  const name = data.benchmark ? benchmarkName(data.benchmark) : 'Benchmark'
  const years = [...data.years].reverse()
  const rows = (showAll ? years : years.slice(0, SHOWN)).map((row) => el('tr', {},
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

// Draws the record and hands it to the share sheet; the button says how it went.
function shareButton(data: Years, scope: { account: number | null, accountName: string | null }): HTMLElement {
  const button = el('button', { type: 'button', class: 'button button--small button--quiet', text: 'Share' }) as HTMLButtonElement
  button.addEventListener('click', async () => {
    button.disabled = true
    button.textContent = 'Making...'
    try {
      const history = await getHistory('max', scope.account)
      const result = await shareImage(await recordImage(data, history, scope.accountName))
      button.textContent = result === 'downloaded' ? 'Saved' : 'Share'
    } catch {
      button.textContent = 'Could not share'
    }
    button.disabled = false
    window.setTimeout(() => { button.textContent = 'Share' }, 2500)
  })
  return button
}

export function yearsPanel(data: Years | null, scope: { account: number | null, accountName: string | null } = { account: null, accountName: null }): HTMLElement | '' {
  if (!data?.years.length) return ''
  const panel = el('section', { class: 'panel overview-years' })
  const note = data.benchmark
    ? `Time-weighted returns in ${data.currency}, ${benchmarkName(data.benchmark)}'s with its dividends reinvested, from ${shortDate(data.since?.from)}. A year the benchmark has no price for at its start shows a dash.`
    : 'Choose a benchmark in Settings, such as an S&P 500 fund, to see each year next to it.'
  // Made once, so a redraw for more years keeps a share in progress.
  const share = shareButton(data, scope)
  const draw = (): void => {
    const more = data.years.length > SHOWN
      ? el('button', { type: 'button', class: 'button button--small button--quiet', 'aria-expanded': String(showAll), text: showAll ? 'Last five years' : `All ${data.years.length} years` })
      : ''
    if (more) more.addEventListener('click', () => { showAll = !showAll; draw() })
    panel.replaceChildren(
      el('div', { class: 'panel-head' }, el('h2', { text: 'Year by year' }),
        el('div', { class: 'row' },
          data.benchmark ? more : el('a', { class: 'button button--small button--quiet', href: '/settings', text: 'Choose a benchmark' }),
          share)),
      el('div', { class: 'years-scroll' }, table(data)),
      data.benchmark || !more ? '' : more,
      el('p', { class: 'field-hint', text: note }))
  }
  draw()
  return panel
}
