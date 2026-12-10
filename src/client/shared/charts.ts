// Two small charts drawn as SVG: the allocation bar with its table, and a
// price line with a hover readout. Colours come from --chart-* tokens in
// fixed order; past five slices fold into Other.
import { el } from './dom.js'
import { money, percent, shortDate } from './money.js'
import type { Slice } from './wealth-api.js'

const SVG = 'http://www.w3.org/2000/svg'
const MAX_SLICES = 5

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attributes: Record<string, string | number>): SVGElementTagNameMap[K] {
  const element = document.createElementNS(SVG, tag)
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value))
  return element
}

// Keeps the largest slices and folds the rest into one "Other".
export function foldSlices(slices: Slice[], max = MAX_SLICES): Array<Slice & { color: string }> {
  const kept = slices.slice(0, slices.length > max ? max - 1 : max)
  const rest = slices.slice(kept.length)
  const folded = rest.length
    ? [...kept, { key: '__other', label: `Other (${rest.length})`, valueBase: rest.reduce((sum, slice) => sum + slice.valueBase, 0), share: rest.reduce((sum, slice) => sum + slice.share, 0) }]
    : kept
  return folded.map((slice, index) => ({ ...slice, color: slice.key === '__other' ? 'var(--chart-other)' : `var(--chart-${index + 1})` }))
}

// A stacked bar with a 2px gap between parts, and a table that names each
// part with its share and value, so colour is never the only key.
export function allocationChart(slices: Slice[], currency: string, label: string): HTMLElement {
  const parts = foldSlices(slices)
  const bar = el('div', { class: 'alloc-bar', role: 'img', 'aria-label': `${label}: ${parts.map((part) => `${part.label} ${percent(part.share)}`).join(', ')}` })
  for (const part of parts) {
    const segment = el('span', { class: 'alloc-segment', title: `${part.label}: ${percent(part.share)}` })
    segment.style.flexGrow = String(Math.max(part.share, 0.002))
    segment.style.background = part.color
    bar.append(segment)
  }
  const rows = parts.map((part) => el('tr', {},
    el('th', { scope: 'row' }, el('span', { class: 'alloc-name' }, el('span', { class: 'alloc-swatch', style: `background:${part.color}` }), part.label)),
    el('td', { class: 'num', text: percent(part.share) }),
    el('td', { class: 'num alloc-value', text: money(part.valueBase, currency, { compact: true }) })))
  return el('div', { class: 'alloc' }, bar,
    el('table', { class: 'alloc-table' },
      el('caption', { class: 'visually-hidden', text: label }),
      el('tbody', {}, ...rows)))
}

export interface LinePoint {
  date: string
  value: number
}

export interface LineReference {
  label: string
  values: number[]
}

// A second solid line to compare with (a benchmark); null leaves a gap.
export interface LineCompare {
  label: string
  values: Array<number | null>
}

// One series over time: a 2px line, a light area, a crosshair and readout.
// A reference series (what was put in, say) is drawn dashed on the same axis
// and named in a legend and in the readout.
export function lineChart(points: LinePoint[], format: (value: number) => string, label: string, options: { name?: string, reference?: LineReference, compare?: LineCompare } = {}): HTMLElement {
  const reference = options.reference && options.reference.values.length === points.length ? options.reference : null
  const compare = options.compare && options.compare.values.length === points.length && options.compare.values.some((value) => value !== null) ? options.compare : null
  const width = 640
  const height = 200
  const pad = { top: 12, right: 8, bottom: 22, left: 8 }
  const wrap = el('figure', { class: 'line-chart' })
  if (points.length < 2) {
    wrap.append(el('p', { class: 'line-chart-empty', text: 'Not enough prices yet to draw a chart.' }))
    return wrap
  }
  const values = [...points.map((point) => point.value), ...(reference?.values ?? []), ...(compare?.values.filter((value): value is number => value !== null) ?? [])]
  let low = values.reduce((min, value) => Math.min(min, value), Infinity)
  let high = values.reduce((max, value) => Math.max(max, value), -Infinity)
  if (high === low) { high += 1; low -= 1 }
  const span = high - low
  low -= span * 0.08
  high += span * 0.08
  const x = (index: number): number => pad.left + (index / (points.length - 1)) * (width - pad.left - pad.right)
  const y = (value: number): number => pad.top + (1 - (value - low) / (high - low)) * (height - pad.top - pad.bottom)
  const line = points.map((point, index) => `${index ? 'L' : 'M'}${x(index).toFixed(1)},${y(point.value).toFixed(1)}`).join('')
  const base = height - pad.bottom
  const chart = svg('svg', { viewBox: `0 0 ${width} ${height}`, class: 'line-chart-svg', role: 'img', 'aria-label': `${label}, ${shortDate(points[0].date)} to ${shortDate(points.at(-1)!.date)}` })
  chart.append(
    svg('line', { x1: pad.left, x2: width - pad.right, y1: base, y2: base, class: 'line-chart-axis' }),
    svg('path', { d: `${line}L${x(points.length - 1).toFixed(1)},${base}L${x(0).toFixed(1)},${base}Z`, class: 'line-chart-area' }),
    svg('path', { d: line, class: 'line-chart-line' }))
  if (reference) {
    chart.append(svg('path', { d: reference.values.map((value, index) => `${index ? 'L' : 'M'}${x(index).toFixed(1)},${y(value).toFixed(1)}`).join(''), class: 'line-chart-reference' }))
  }
  if (compare) {
    let path = ''
    let pen = false
    compare.values.forEach((value, index) => {
      if (value === null) { pen = false; return }
      path += `${pen ? 'L' : 'M'}${x(index).toFixed(1)},${y(value).toFixed(1)}`
      pen = true
    })
    chart.append(svg('path', { d: path, class: 'line-chart-compare' }))
  }
  const cross = svg('line', { y1: pad.top, y2: base, class: 'line-chart-cross' })
  const dot = svg('circle', { r: 4.5, class: 'line-chart-dot' })
  const hover = svg('g', { class: 'line-chart-hover' })
  hover.append(cross, dot)
  chart.append(hover)
  const ends = el('div', { class: 'line-chart-ends' }, el('span', { text: shortDate(points[0].date) }), el('span', { text: shortDate(points.at(-1)!.date) }))
  const readout = el('figcaption', { class: 'line-chart-readout', 'aria-live': 'polite' })
  // Each other line's value at the day shown sits beside its name in the
  // legend, so the readout keeps to the main line.
  const referenceValue = el('span', { class: 'num line-chart-legend-value' })
  const compareValue = el('span', { class: 'num line-chart-legend-value' })
  const show = (index: number): void => {
    const point = points[index]
    cross.setAttribute('x1', x(index).toFixed(1))
    cross.setAttribute('x2', x(index).toFixed(1))
    dot.setAttribute('cx', x(index).toFixed(1))
    dot.setAttribute('cy', y(point.value).toFixed(1))
    readout.replaceChildren(
      el('strong', { class: 'num', text: format(point.value) }),
      el('span', { text: shortDate(point.date) }))
    if (reference) referenceValue.textContent = format(reference.values[index])
    if (compare) compareValue.textContent = compare.values[index] === null ? '—' : format(compare.values[index] as number)
  }
  const reset = (): void => {
    hover.classList.remove('line-chart-hover--on')
    show(points.length - 1)
  }
  chart.addEventListener('pointermove', (event) => {
    const box = chart.getBoundingClientRect()
    const ratio = (event.clientX - box.left) / box.width
    const index = Math.round(((ratio * width - pad.left) / (width - pad.left - pad.right)) * (points.length - 1))
    hover.classList.add('line-chart-hover--on')
    show(Math.min(points.length - 1, Math.max(0, index)))
  })
  chart.addEventListener('pointerleave', reset)
  reset()
  const legend = reference || compare
    ? el('div', { class: 'line-chart-legend' },
      el('span', {}, el('span', { class: 'line-chart-key' }), options.name ?? label),
      compare ? el('span', {}, el('span', { class: 'line-chart-key line-chart-key--compare' }), compare.label, compareValue) : '',
      reference ? el('span', {}, el('span', { class: 'line-chart-key line-chart-key--ref' }), reference.label, referenceValue) : '')
    : ''
  wrap.append(readout, chart, ends, legend)
  return wrap
}
