// The Overview's chart as an image to share, laid out as the panel is on a
// phone and drawn from the same chart (charts.ts lineChart), scaled up: the
// title, the range's figures, the readout, the lines, the dates and the
// legend. Without amounts no money figure is drawn: Value keeps its
// money-weighted return. Light whatever the theme. instruction.md 10.1.
import { benchmarkName } from '../shared/benchmark-name.js'
import { money, percent } from '../shared/money.js'
import { C, M, W, drawSvg, font, loadFonts, masthead, sheet, text, toFile, toned } from '../shared/share-canvas.js'
import type { History, HistoryRange } from '../shared/wealth-api.js'
import { chartFigure, type Mode } from './value-chart.js'

export type ChartMode = Mode
export interface ChartImage { history: History, mode: ChartMode, accountName: string | null, benchmark: boolean, amounts: boolean }

// The phone panel's 318px inner width to the image's 864px.
const K = 2.7
const PAD = Math.round(18 * K)
const X0 = M + PAD
const X1 = W - M - PAD
const RANGE_TITLES: Record<HistoryRange, string> = { '1m': 'Past month', ytd: 'This year', '1y': 'Past year', '5y': 'Past five years', max: 'Since the start' }
const signed = (value: number | null): string => percent(value, { signed: true })
const monthYear = (date: string): string => new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { month: 'short', year: 'numeric', timeZone: 'UTC' })
const shortDay = (date: string): string => new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

type Part = { text: string, font: string, color: string }
const muted = (value: string, size = 15): Part => ({ text: value, font: font(400, size * K), color: C.muted })
const strong = (value: string, color: string = C.text, size = 15): Part => ({ text: value, font: font(700, size * K), color })

// Groups of parts on one baseline, a word space inside a group, a wider gap
// between groups, as the panel's returns line.
function partsLine(g: CanvasRenderingContext2D, groups: Part[][], y: number): void {
  let x = X0
  for (const group of groups) {
    group.forEach((part, index) => {
      x += text(g, part.text, x, y, { font: part.font, color: part.color }) + (index < group.length - 1 ? 5 * K : 0)
    })
    x += 12 * K
  }
}

// The panel's lines in the light theme, at the image's scale.
function styledSvg(figure: HTMLElement): SVGSVGElement | null {
  const source = figure.querySelector('svg')
  if (!source) return null
  const svg = source.cloneNode(true) as SVGSVGElement
  svg.querySelector('.line-chart-hover')?.remove()
  const style: Record<string, string> = {
    'line-chart-axis': `stroke:${C.border};stroke-width:${K}`,
    'line-chart-area': 'fill:rgba(37,125,224,0.10)',
    'line-chart-line': `fill:none;stroke:${C.you};stroke-width:${2 * K};stroke-linejoin:round;vector-effect:non-scaling-stroke`,
    'line-chart-compare': `fill:none;stroke:${C.bench};stroke-width:${2 * K};stroke-linejoin:round;vector-effect:non-scaling-stroke`,
    'line-chart-reference': `fill:none;stroke:${C.muted};stroke-width:${1.5 * K};stroke-dasharray:${5 * K} ${4 * K};vector-effect:non-scaling-stroke`
  }
  for (const node of svg.querySelectorAll<SVGElement>('[class]')) {
    const rule = style[node.getAttribute('class') ?? '']
    if (rule) node.setAttribute('style', rule)
  }
  return svg
}

export async function chartImage({ history, mode, accountName, benchmark, amounts }: ChartImage): Promise<File> {
  await loadFonts()
  const shown = benchmark ? history : { ...history, benchmark: null }
  const figure = chartFigure(shown, mode)
  const svg = styledSvg(figure)
  const bench = shown.benchmark
  const name = bench ? benchmarkName(bench.asset) : null
  const money_ = mode === 'value' && amounts

  // The range's figures, one kind per view, as the panel's returns line.
  const groups: Part[][] = mode === 'growth'
    ? [[muted('You'), strong(signed(history.returns.timeWeighted), toned(history.returns.timeWeighted))],
        ...(bench && name ? [[muted(name), strong(signed(bench.timeWeighted)), ...(bench.from && history.from && bench.from > history.from ? [muted(`since ${shortDay(bench.from)}`)] : [])]] : [])]
    : [...(money_ ? [[strong(money(history.gain, history.currency, { signed: true }), toned(history.gain)), muted('gain')]] : []),
        [strong(signed(history.returns.moneyWeighted), toned(history.returns.moneyWeighted)), ...(history.returns.annualised ? [muted('a year')] : [])]]
  const readoutValue = mode === 'growth' || money_ ? figure.querySelector('.line-chart-readout strong')?.textContent ?? '' : ''
  const readoutDate = figure.querySelector('.line-chart-readout span')?.textContent ?? ''
  const ends = [...figure.querySelectorAll('.line-chart-ends span')].map((span) => span.textContent ?? '')
  // Legend entries: the key's kind, the name, the value at the last day.
  const legend = [...figure.querySelectorAll('.line-chart-legend > span')].map((entry) => {
    const key = entry.querySelector('.line-chart-key')?.className ?? ''
    const value = entry.querySelector('.line-chart-legend-value')?.textContent ?? ''
    const label = (entry.textContent ?? '').slice(0, (entry.textContent ?? '').length - value.length)
    return { kind: key.includes('--ref') ? 'ref' : key.includes('--compare') ? 'compare' : 'main', label, value: mode === 'growth' || money_ ? value : '' }
  })

  // Lay out top to bottom, then size the sheet to it.
  const chartHeight = Math.round((X1 - X0) * 200 / 640)
  const cardTop = 150
  const titleY = cardTop + PAD + 17 * K
  const returnsY = titleY + 30 * K
  const readoutY = readoutValue ? returnsY + 38 * K : returnsY
  const svgTop = readoutY + 12 * K
  const endsY = svgTop + chartHeight + 18 * K
  const measure = sheet(10).g
  const legendRows: Array<typeof legend> = [[]]
  let used = 0
  for (const entry of legend) {
    measure.font = font(400, 12 * K)
    const width = 22 * K + measure.measureText(entry.label).width + (entry.value ? 6 * K + measure.measureText(entry.value).width : 0)
    if (used && used + width > X1 - X0) { legendRows.push([]); used = 0 }
    legendRows.at(-1)!.push(entry)
    used += width + 16 * K
  }
  const legendY = endsY + 22 * K
  const cardBottom = (legend.length ? legendY + (legendRows.length - 1) * 20 * K : endsY) + PAD
  const height = Math.round(cardBottom + 90)

  const { canvas, g } = sheet(height)
  masthead(g)
  g.fillStyle = C.surface
  g.strokeStyle = C.border
  g.lineWidth = 2
  g.beginPath(); g.roundRect(M, cardTop, W - 2 * M, cardBottom - cardTop, 18 * K); g.fill(); g.stroke()

  text(g, mode === 'growth' ? 'Growth of 100' : `Value over time`, X0, titleY, { font: font(800, 17 * K) })
  const range = history.range === 'max' && history.from ? `Since ${monthYear(history.from)}` : RANGE_TITLES[history.range]
  text(g, `${accountName ? `${accountName} · ` : ''}${range}`, X1, titleY, { font: font(400, 13 * K), color: C.muted, align: 'right' })
  partsLine(g, groups, returnsY)
  if (readoutValue) {
    const width = text(g, readoutValue, X0, readoutY, { font: font(800, 21 * K) })
    text(g, readoutDate, X0 + width + 10 * K, readoutY, { font: font(400, 12 * K), color: C.muted })
  }
  if (svg) await drawSvg(g, svg, X0, svgTop, X1 - X0, chartHeight)
  if (ends.length === 2) {
    text(g, ends[0], X0, endsY, { font: font(400, 12 * K), color: C.muted })
    text(g, ends[1], X1, endsY, { font: font(400, 12 * K), color: C.muted, align: 'right' })
  }
  legendRows.forEach((row, line) => {
    let x = X0
    const y = legendY + line * 20 * K
    for (const entry of row) {
      const color = entry.kind === 'main' ? C.you : entry.kind === 'compare' ? C.bench : C.muted
      g.fillStyle = color
      if (entry.kind === 'ref') for (let dash = 0; dash < 16 * K; dash += 9) g.fillRect(x + dash, y - 5 * K, 5, 1.5 * K)
      else g.fillRect(x, y - 5 * K, 16 * K, 2 * K)
      x += 22 * K
      x += text(g, entry.label, x, y, { font: font(400, 12 * K), color: C.muted })
      if (entry.value) x += 6 * K + text(g, entry.value, x + 6 * K, y, { font: font(600, 12 * K) })
      x += 16 * K
    }
  })

  const note = mode === 'growth'
    ? `Time-weighted, in ${history.currency}${name ? `; ${name} with dividends reinvested` : ''}.`
    : money_ ? `In ${history.currency}. The gain is the change in value less the money put in.` : `Money-weighted, in ${history.currency}; no amounts shown.`
  text(g, note, M, height - 40, { font: font(400, 11 * K), color: C.muted })
  return toFile(canvas, `wealthai-${mode}`)
}
