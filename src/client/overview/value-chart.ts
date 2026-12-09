// The value over time under the total: a line for the value, a dashed one
// for the money put in and, with a benchmark chosen, a line for the same money
// in it, over a chosen range. instruction.md 10.1.
import { lineChart } from '../shared/charts.js'
import { el } from '../shared/dom.js'
import { ApiError } from '../shared/http.js'
import { pct } from '../shared/figures.js'
import { money, shortDate } from '../shared/money.js'
import { skeleton } from '../shared/page-states.js'
import { choiceGroup } from '../shared/sheet.js'
import { getHistory, type History, type HistoryRange } from '../shared/wealth-api.js'

export const RANGES: Array<[HistoryRange, string]> = [['1m', '1M'], ['ytd', 'YTD'], ['1y', '1Y'], ['max', 'Max']]
const RANGE_WORDS: Record<HistoryRange, string> = { '1m': 'this month', ytd: 'this year', '1y': 'over a year', max: 'since the start' }
let lastRange: HistoryRange = '1y'
let rangeChosen = false

const EXPLAIN = {
  time: 'How the investments did, whatever you put in or took out when. Compare it with an index.',
  money: 'How your money did, the timing of your buys and sales included.',
  benchmark: 'The benchmark\'s return over the range, dividends reinvested, in your currency. Compare it with the time-weighted return.'
}

// The range's returns on one line; tapping one shows what it means.
function returnsRow(history: History): HTMLElement {
  const { timeWeighted, moneyWeighted, annualised } = history.returns
  const hint = el('p', { class: 'field-hint overview-returns-hint', hidden: true })
  const figure = (key: keyof typeof EXPLAIN, label: string, value: number | null, unit = ''): HTMLElement => {
    const button = el('button', { type: 'button', class: 'overview-return', title: EXPLAIN[key], 'aria-expanded': 'false' },
      el('span', { class: 'overview-return-label', text: label }),
      pct(value, { signed: true, toned: key !== 'benchmark' }),
      unit ? el('span', { class: 'overview-return-unit', text: unit }) : '')
    button.addEventListener('click', () => {
      const open = button.getAttribute('aria-expanded') !== 'true'
      for (const other of row.querySelectorAll('.overview-return')) other.setAttribute('aria-expanded', 'false')
      button.setAttribute('aria-expanded', String(open))
      hint.textContent = EXPLAIN[key]
      hint.hidden = !open
    })
    return button
  }
  const benchmark = history.benchmark
  const late = benchmark?.from && benchmark.from !== history.points[0]?.date
  const row = el('div', { class: 'overview-returns' },
    el('span', { class: 'overview-returns-range', text: `${RANGE_WORDS[history.range][0].toUpperCase()}${RANGE_WORDS[history.range].slice(1)}` }),
    figure('time', 'time-weighted', timeWeighted),
    figure('money', 'money-weighted', moneyWeighted, annualised ? 'a year' : ''),
    benchmark ? figure('benchmark', benchmark.asset.symbol, benchmark.timeWeighted, late ? `since ${shortDate(benchmark.from)}` : '') : '')
  return el('div', {}, row, hint)
}

// The long view opens on Max until a range is chosen.
export function valuePanel(account: number | null, options: { longView?: boolean } = {}): HTMLElement {
  if (options.longView && !rangeChosen) lastRange = 'max'
  const holder = el('div', { class: 'overview-chart' })
  const load = (range: HistoryRange): void => {
    lastRange = range
    holder.replaceChildren(skeleton({ height: 220 }))
    getHistory(range, account).then((history) => {
      if (range !== lastRange) return
      const points = history.points.map((point) => ({ date: point.date, value: point.value }))
      holder.replaceChildren(returnsRow(history), lineChart(points, (value) => money(value, history.currency), `Value in ${history.currency}`, {
        name: 'Value',
        reference: { label: 'Net invested', values: history.points.map((point) => point.netDeposits) },
        compare: history.benchmark ? { label: `Same money in ${history.benchmark.asset.symbol}`, values: history.benchmark.values } : undefined
      }))
    }, (error) => holder.replaceChildren(el('p', { class: 'muted', text: error instanceof ApiError ? error.message : 'The value history could not be loaded.' })))
  }
  load(lastRange)
  return el('section', { class: 'panel overview-value' },
    el('div', { class: 'panel-head' }, el('h2', { text: 'Value over time' }), choiceGroup('Range', RANGES, lastRange, (value) => {
      rangeChosen = true
      load(value as HistoryRange)
    })),
    holder)
}
