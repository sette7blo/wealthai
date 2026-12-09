// The value over time under the total: a line for the value, a dashed one
// for the money put in and, with a benchmark chosen, a line for the same money
// in it, over a chosen range. instruction.md 10.1.
import { lineChart } from '../shared/charts.js'
import { el } from '../shared/dom.js'
import { ApiError } from '../shared/http.js'
import { pct } from '../shared/figures.js'
import { money, shortDate, tone } from '../shared/money.js'
import { skeleton } from '../shared/page-states.js'
import { choiceGroup } from '../shared/sheet.js'
import { getHistory, type History, type HistoryRange } from '../shared/wealth-api.js'

export const RANGES: Array<[HistoryRange, string]> = [['1m', '1M'], ['ytd', 'YTD'], ['1y', '1Y'], ['max', 'Max']]
const RANGE_WORDS: Record<HistoryRange, string> = { '1m': 'this month', ytd: 'this year', '1y': 'over a year', max: 'since the start' }
let lastRange: HistoryRange = '1y'
let rangeChosen = false

// The range's result as a pill for the hero, next to today's change.
export function rangePill(history: History): HTMLElement {
  const gainTone = tone(history.gain)
  return el('span', { class: 'overview-range-change' },
    el('span', { class: `overview-delta${gainTone ? ` overview-delta--${gainTone}` : ''}` },
      el('span', { class: 'num', text: money(history.gain, history.currency, { signed: true }) })),
    el('span', { class: 'muted', text: RANGE_WORDS[history.range] }))
}

const EXPLAIN = {
  time: 'How the investments did, whatever you put in or took out when. Compare it with an index.',
  money: 'How your money did, the timing of your buys and sales included.',
  benchmark: 'The benchmark\'s return over the range, dividends reinvested, in your currency. Compare it with the time-weighted return.'
}

// The two returns for the range; tapping one shows what it means.
function returnsRow(history: History): HTMLElement {
  const { timeWeighted, moneyWeighted, annualised } = history.returns
  const hint = el('p', { class: 'field-hint overview-returns-hint', hidden: true })
  const figure = (key: keyof typeof EXPLAIN, label: string, value: number | null, unit: string): HTMLElement => {
    const button = el('button', { type: 'button', class: 'overview-return', title: EXPLAIN[key], 'aria-expanded': 'false' },
      el('span', { class: 'overview-return-label', text: label }),
      el('strong', {}, pct(value, { signed: true, toned: true })),
      el('span', { class: 'overview-return-unit', text: unit }))
    button.addEventListener('click', () => {
      const open = button.getAttribute('aria-expanded') !== 'true' || hint.textContent !== EXPLAIN[key]
      for (const other of row.querySelectorAll('.overview-return')) other.setAttribute('aria-expanded', 'false')
      button.setAttribute('aria-expanded', String(open))
      hint.textContent = EXPLAIN[key]
      hint.hidden = !open
    })
    return button
  }
  const row = el('div', { class: 'overview-returns' },
    figure('time', 'Time-weighted', timeWeighted, RANGE_WORDS[history.range]),
    figure('money', 'Money-weighted', moneyWeighted, annualised ? 'a year' : RANGE_WORDS[history.range]),
    history.benchmark ? figure('benchmark', history.benchmark.asset.symbol, history.benchmark.timeWeighted, history.benchmark.from && history.benchmark.from !== history.points[0]?.date ? `since ${shortDate(history.benchmark.from)}` : RANGE_WORDS[history.range]) : '')
  return el('div', {}, row, hint)
}

// onLoad gets each loaded range, so the hero and returns can follow it.
// The long view opens on Max until a range is chosen.
export function valuePanel(account: number | null, onLoad: (history: History) => void, options: { longView?: boolean } = {}): HTMLElement {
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
      onLoad(history)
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
