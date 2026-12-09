// The value over time under the total: a line for the value and a dashed one
// for the money put in, over a chosen range. instruction.md 10.1.
import { lineChart } from '../shared/charts.js'
import { el } from '../shared/dom.js'
import { ApiError } from '../shared/http.js'
import { money, tone } from '../shared/money.js'
import { skeleton } from '../shared/page-states.js'
import { choiceGroup } from '../shared/sheet.js'
import { getHistory, type History, type HistoryRange } from '../shared/wealth-api.js'

export const RANGES: Array<[HistoryRange, string]> = [['1m', '1M'], ['ytd', 'YTD'], ['1y', '1Y'], ['max', 'Max']]
const RANGE_WORDS: Record<HistoryRange, string> = { '1m': 'this month', ytd: 'this year', '1y': 'over a year', max: 'since the start' }
let lastRange: HistoryRange = '1y'

// The range's result as a pill for the hero, next to today's change.
export function rangePill(history: History): HTMLElement {
  const gainTone = tone(history.gain)
  return el('span', { class: 'overview-range-change' },
    el('span', { class: `overview-delta${gainTone ? ` overview-delta--${gainTone}` : ''}` },
      el('span', { class: 'num', text: money(history.gain, history.currency, { signed: true }) })),
    el('span', { class: 'muted', text: RANGE_WORDS[history.range] }))
}

// onLoad gets each loaded range, so the hero and returns can follow it.
export function valuePanel(account: number | null, onLoad: (history: History) => void): HTMLElement {
  const holder = el('div', { class: 'overview-chart' })
  const load = (range: HistoryRange): void => {
    lastRange = range
    holder.replaceChildren(skeleton({ height: 220 }))
    getHistory(range, account).then((history) => {
      if (range !== lastRange) return
      const points = history.points.map((point) => ({ date: point.date, value: point.value }))
      holder.replaceChildren(lineChart(points, (value) => money(value, history.currency), `Value in ${history.currency}`, {
        name: 'Value',
        reference: { label: 'Net invested', values: history.points.map((point) => point.netDeposits) }
      }))
      onLoad(history)
    }, (error) => holder.replaceChildren(el('p', { class: 'muted', text: error instanceof ApiError ? error.message : 'The value history could not be loaded.' })))
  }
  load(lastRange)
  return el('section', { class: 'panel overview-value' },
    el('div', { class: 'panel-head' }, el('h2', { text: 'Value over time' }), choiceGroup('Range', RANGES, lastRange, (value) => load(value as HistoryRange))),
    holder)
}
