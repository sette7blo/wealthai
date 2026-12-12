// The value over time under the total: a line for the value, a dashed one
// for the money put in and, with a benchmark chosen, a line for the same money
// in it, over a chosen range. instruction.md 10.1.
import { lineChart } from '../shared/charts.js'
import { benchmarkName } from '../shared/benchmark-name.js'
import { el } from '../shared/dom.js'
import { ApiError } from '../shared/http.js'
import { infoButton, pct } from '../shared/figures.js'
import { money, shortDate, tone } from '../shared/money.js'
import { skeleton } from '../shared/page-states.js'
import { segmented } from '../shared/sheet.js'
import { getHistory, type History, type HistoryRange } from '../shared/wealth-api.js'
import { openChartShare, shareIcon } from './chart-share.js'

// Years before days: the ranges an asset's price also offers.
export const RANGES: Array<[HistoryRange, string]> = [['1y', '1Y'], ['5y', '5Y'], ['max', 'All']]
const RANGE_WORDS: Record<HistoryRange, string> = { '1m': 'this month', ytd: 'this year', '1y': 'over a year', '5y': 'over five years', max: 'since the start' }
let lastRange: HistoryRange = '5y'
let rangeChosen = false

const EXPLAIN = {
  growth: 'Time-weighted: how the investments did, whatever you put in or took out when, next to the benchmark\'s return over the same days with its dividends reinvested. This is how Berkshire\'s letters compare themselves with the S&P 500.',
  value: 'The gain is the change in value less the money you put in. The money-weighted return is how your money did, the timing of your buys and sales included.'
}

// One line of the range's figures, one kind per mode: in Growth both returns
// are time-weighted totals; in Value the gain in money and the
// money-weighted return.
function returnsLine(history: History, mode: Mode): HTMLElement {
  const { timeWeighted, moneyWeighted, annualised } = history.returns
  const benchmark = history.benchmark
  const late = benchmark?.from && benchmark.from !== history.points[0]?.date
  const item = (...children: Array<Node | string>): HTMLElement => el('span', { class: 'overview-return' }, ...children)
  const muted = (text: string): HTMLElement => el('span', { class: 'muted', text })
  const parts = mode === 'growth'
    ? [item(muted('You'), pct(timeWeighted, { signed: true, toned: true })),
        benchmark ? item(muted(benchmarkName(benchmark.asset)), pct(benchmark.timeWeighted, { signed: true }), late ? muted(`since ${shortDate(benchmark.from)}`) : '') : '']
    : [item(el('span', { class: `num ${tone(history.gain) ? `tone-${tone(history.gain)}` : ''}`, text: money(history.gain, history.currency, { signed: true }) }), muted('gain')),
        item(pct(moneyWeighted, { signed: true, toned: true }), annualised ? muted('a year') : '')]
  // The range is the switch right above, so the line does not repeat it.
  return el('p', { class: 'overview-returns', 'aria-label': `Returns ${RANGE_WORDS[history.range]}` }, ...parts, infoButton(mode === 'growth' ? 'Growth' : 'Value', EXPLAIN[mode]))
}

export type Mode = 'value' | 'growth'
const MODES: Array<[Mode, string]> = [['growth', 'Growth'], ['value', 'Value']]
let lastMode: Mode = 'value'
let modeChosen = false

// Growth: 100 put in at the start, grown by the time-weighted return, next to
// the benchmark's from the same day; money put in later does not move it.
function growthChart(history: History): HTMLElement {
  const first = history.points.findIndex((point) => point.growth !== null)
  if (first < 0) return el('p', { class: 'muted', text: 'Nothing was invested over this range.' })
  const points = history.points.slice(first).map((point) => ({ date: point.date, value: point.growth ?? 100 }))
  const start = points[0].value
  return lineChart(points, (value) => (value / start * 100).toFixed(1), 'Growth of 100', {
    name: 'You',
    reference: { label: 'Start', values: points.map(() => start) },
    compare: history.benchmark ? { label: benchmarkName(history.benchmark.asset), values: history.benchmark.growth.slice(first) } : undefined
  })
}

function valueChart(history: History): HTMLElement {
  const points = history.points.map((point) => ({ date: point.date, value: point.value }))
  return lineChart(points, (value) => money(value, history.currency), `Value in ${history.currency}`, {
    name: 'Value',
    reference: { label: 'Net invested', values: history.points.map((point) => point.netDeposits) },
    compare: history.benchmark ? { label: `Same money in ${benchmarkName(history.benchmark.asset)}`, values: history.benchmark.values } : undefined
  })
}

// The chart as the panel draws it, for the share image.
export const chartFigure = (history: History, mode: Mode): HTMLElement => (mode === 'growth' ? growthChart(history) : valueChart(history))

// The long view opens on All and Growth until they are chosen.
export function valuePanel(account: number | null, options: { longView?: boolean, accountName?: string | null } = {}): HTMLElement {
  if (options.longView && !rangeChosen) lastRange = 'max'
  if (!modeChosen) lastMode = options.longView ? 'growth' : 'value'
  const holder = el('div', { class: 'overview-chart' })
  const title = el('h2')
  let shown: History | null = null
  // Growth or Value: a small two-way switch beside the title.
  const modes = el('div', { class: 'segmented', role: 'group', 'aria-label': 'Show' }, ...MODES.map(([key, label]) => {
    const button = el('button', { type: 'button', 'data-mode': key, 'aria-pressed': String(key === lastMode), text: label })
    button.addEventListener('click', () => {
      modeChosen = true
      lastMode = key
      draw()
    })
    return button
  }))
  const draw = (): void => {
    title.textContent = lastMode === 'growth' ? 'Growth of 100' : 'Value over time'
    for (const button of modes.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.mode === lastMode))
    if (shown) holder.replaceChildren(returnsLine(shown, lastMode), lastMode === 'growth' ? growthChart(shown) : valueChart(shown))
  }
  const load = (range: HistoryRange): void => {
    lastRange = range
    holder.replaceChildren(skeleton({ height: 220 }))
    getHistory(range, account).then((history) => {
      if (range !== lastRange) return
      shown = history
      draw()
    }, (error) => holder.replaceChildren(el('p', { class: 'muted', text: error instanceof ApiError ? error.message : 'The value history could not be loaded.' })))
  }
  const share = shareIcon('Share the chart')
  share.addEventListener('click', () => openChartShare({ mode: lastMode, range: lastRange, account, accountName: options.accountName ?? null }))
  draw()
  load(lastRange)
  return el('section', { class: 'panel overview-value' },
    el('div', { class: 'panel-head overview-value-head' }, title, modes, share),
    el('div', { class: 'overview-ranges' }, segmented('Range', RANGES, lastRange, (value) => {
      rangeChosen = true
      load(value as HistoryRange)
    })),
    holder)
}
