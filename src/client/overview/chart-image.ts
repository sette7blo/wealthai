// The Overview's chart as an image to share, as the owner sets it in the
// share sheet: Growth or Value, a range, the benchmark or not, amounts or not.
// Without amounts no money figure is drawn: Value gives the money-weighted
// return instead of the gain. Light whatever the theme. instruction.md 10.1.
import { benchmarkName } from '../shared/benchmark-name.js'
import { money, percent } from '../shared/money.js'
import { C, H, M, W, font, lineCard, loadFonts, masthead, sheet, text, toFile, toned, type Series } from '../shared/share-canvas.js'
import type { History, HistoryRange } from '../shared/wealth-api.js'
import { monthYear } from './record-image.js'

export type ChartMode = 'growth' | 'value'
export interface ChartImage { history: History, mode: ChartMode, accountName: string | null, benchmark: boolean, amounts: boolean }

const RANGE_TITLES: Record<HistoryRange, string> = { '1m': 'Past month', ytd: 'This year', '1y': 'Past year', max: 'Since the start' }
const signed = (value: number | null): string => percent(value, { signed: true })
const shortDay = (date: string): string => new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

export async function chartImage({ history, mode, accountName, benchmark, amounts }: ChartImage): Promise<File> {
  await loadFonts()
  const { canvas, g } = sheet()
  const bench = benchmark && history.benchmark ? history.benchmark : null
  const name = bench ? benchmarkName(bench.asset) : null
  const range = history.range === 'max' && history.from ? `Since ${monthYear(history.from)}` : RANGE_TITLES[history.range]
  masthead(g)
  text(g, `${accountName ? `${accountName} · ` : ''}${mode === 'growth' ? 'Growth of 100' : 'Value'} · ${range}`, M, 196, { font: font(600, 32), color: C.muted })

  let series: Series[]
  if (mode === 'growth') {
    // The range starts at 100, as on screen.
    const first = history.points.findIndex((point) => point.growth !== null)
    const start = first < 0 ? 100 : history.points[first].growth ?? 100
    const scale = (value: number | null): number | null => (value === null ? null : value / start * 100)
    const you = history.points.slice(Math.max(0, first)).map((point) => scale(point.growth))
    const own = history.returns.timeWeighted
    const width = text(g, signed(own), M, 300, { font: font(800, 96), color: toned(own) })
    text(g, ' you', M + width, 300, { font: font(500, 36), color: C.muted })
    if (bench && name) {
      const lead = text(g, `${name} `, M, 362, { font: font(500, 34), color: C.muted })
      text(g, `${signed(bench.timeWeighted)}${bench.from && history.from && bench.from > history.from ? ` since ${shortDay(bench.from)}` : ''}`, M + lead, 362, { font: font(700, 34) })
    }
    series = [{ values: you, color: C.you, width: 6, label: 'You' }]
    if (bench && name) series.push({ values: bench.growth.slice(Math.max(0, first)).map(scale), color: C.bench, width: 4, label: name })
    series.push({ values: you.map(() => 100), color: C.baseline, width: 2, label: 'Start', dashed: true })
  } else {
    const weighted = history.returns.moneyWeighted
    const per = history.returns.annualised ? ' a year' : ''
    if (amounts) {
      const last = history.points.at(-1)?.value ?? null
      text(g, money(last, history.currency), M, 300, { font: font(800, 96) })
      const lead = text(g, money(history.gain, history.currency, { signed: true }), M, 362, { font: font(700, 36), color: toned(history.gain) })
      text(g, ` gain · ${signed(weighted)}${per}`, M + lead, 362, { font: font(500, 36), color: C.muted })
    } else {
      const width = text(g, signed(weighted), M, 300, { font: font(800, 96), color: toned(weighted) })
      text(g, per || ' in all', M + width, 300, { font: font(500, 36), color: C.muted })
      text(g, 'Money-weighted: what your money earned, when you put it in.', M, 362, { font: font(500, 30), color: C.muted })
    }
    series = [{ values: history.points.map((point) => point.value), color: C.you, width: 6, label: 'Value' }]
    if (bench && name) series.push({ values: bench.values, color: C.bench, width: 4, label: `Same money in ${name}` })
    series.push({ values: history.points.map((point) => point.netDeposits), color: C.baseline, width: 3, label: 'Net invested', dashed: true })
  }

  const chartTop = 410
  const chartBottom = H - 150
  lineCard(g, chartTop, chartBottom - chartTop, series, '')
  if (history.from) {
    text(g, shortDay(history.from), M + 36, chartBottom + 50, { font: font(500, 28), color: C.muted })
    text(g, shortDay(history.to), W - M - 36, chartBottom + 50, { font: font(500, 28), color: C.muted, align: 'right' })
  }
  const note = mode === 'growth'
    ? `Time-weighted, in ${history.currency}${name ? `; ${name} with dividends reinvested` : ''}.`
    : amounts ? `In ${history.currency}. The gain is the change in value less the money put in.` : `In ${history.currency}; no amounts shown.`
  text(g, note, M, H - 40, { font: font(500, 26), color: C.muted })
  return toFile(canvas, `wealthai-${mode}`)
}
