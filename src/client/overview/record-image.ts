// The record as an image to share, the page Buffett's letters open with: the
// yearly return since the start next to the benchmark's, the growth of 100
// against it, and the years. Percentages only, whatever privacy says: a
// shared image travels. Light whatever the theme. instruction.md 10.1.
import { benchmarkName } from '../shared/benchmark-name.js'
import { percent } from '../shared/money.js'
import type { History, Years } from '../shared/wealth-api.js'

const W = 1080
const H = 1350
const M = 60
// The light theme's tokens (app/styles/tokens.css), fixed so a dark device
// still shares a light image.
const C = { bg: '#f3f3f0', surface: '#ffffff', border: '#deded8', text: '#15171c', muted: '#63655f', gain: '#1d7444', loss: '#b0342b', you: '#257de0', bench: '#f47230', baseline: '#a3a39b' }
const ROWS = 5

const font = (weight: number, size: number): string => `${weight} ${size}px Archivo, ui-sans-serif, system-ui, sans-serif`
const toned = (value: number | null): string => (value === null || Math.abs(value) < 0.0005 ? C.text : value > 0 ? C.gain : C.loss)
const signed = (value: number | null): string => percent(value, { signed: true })
const monthYear = (date: string): string => new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { month: 'short', year: 'numeric', timeZone: 'UTC' })

function card(g: CanvasRenderingContext2D, y: number, height: number): void {
  g.fillStyle = C.surface
  g.strokeStyle = C.border
  g.lineWidth = 2
  g.beginPath()
  g.roundRect(M, y, W - 2 * M, height, 28)
  g.fill()
  g.stroke()
}

function text(g: CanvasRenderingContext2D, value: string, x: number, y: number, style: { font: string, color?: string, align?: CanvasTextAlign }): number {
  g.font = style.font
  g.fillStyle = style.color ?? C.text
  g.textAlign = style.align ?? 'left'
  g.fillText(value, x, y)
  return g.measureText(value).width
}

// The growth of 100 since the start, you and the benchmark on one scale.
function chart(g: CanvasRenderingContext2D, history: History, top: number, height: number, name: string | null): void {
  card(g, top, height)
  const left = M + 36
  const right = W - M - 36
  const plotTop = top + 90
  const plotBottom = top + height - 40
  const you = history.points.map((point) => point.growth)
  const bench = history.benchmark?.growth ?? []
  const all = [100, ...you, ...bench].filter((value): value is number => value !== null && Number.isFinite(value))
  const low = Math.min(...all)
  const high = Math.max(...all)
  const pad = (high - low) * 0.08 || 1
  const y = (value: number): number => plotBottom - ((value - (low - pad)) / (high - low + 2 * pad)) * (plotBottom - plotTop)
  const x = (index: number): number => left + (index / Math.max(1, you.length - 1)) * (right - left)
  g.setLineDash([10, 10])
  g.strokeStyle = C.baseline
  g.lineWidth = 2
  g.beginPath(); g.moveTo(left, y(100)); g.lineTo(right, y(100)); g.stroke()
  g.setLineDash([])
  const line = (values: Array<number | null>, color: string, width: number): void => {
    g.strokeStyle = color
    g.lineWidth = width
    g.lineJoin = 'round'
    g.beginPath()
    let started = false
    values.forEach((value, index) => {
      if (value === null || !Number.isFinite(value)) return
      if (started) g.lineTo(x(index), y(value))
      else { g.moveTo(x(index), y(value)); started = true }
    })
    g.stroke()
  }
  if (bench.length) line(bench, C.bench, 4)
  line(you, C.you, 6)
  // Legend: a swatch next to each name, text in text colours.
  let at = left
  const key = (label: string, color: string): void => {
    g.fillStyle = color
    g.fillRect(at, top + 44, 36, 6)
    at += 50 + text(g, label, at + 50, top + 54, { font: font(500, 28), color: C.muted }) + 40
  }
  key('You', C.you)
  if (name && bench.length) key(name, C.bench)
  text(g, 'Growth of 100', right, top + 54, { font: font(500, 28), color: C.muted, align: 'right' })
}

const ROW_HEIGHT = 56
const tableHeight = (years: Years): number => 40 + ROW_HEIGHT * (Math.min(ROWS, years.years.length) + 1 + (years.since ? 1 : 0)) + 20

function table(g: CanvasRenderingContext2D, years: Years, top: number, name: string | null): void {
  const rows = [...years.years].reverse().slice(0, ROWS)
  const since = years.since
  const rowHeight = ROW_HEIGHT
  card(g, top, tableHeight(years))
  const cols = name ? [W - M - 36 - 420, W - M - 36 - 200, W - M - 36] : [W - M - 36]
  let y = top + 40 + 36
  text(g, 'Year', M + 36, y, { font: font(500, 28), color: C.muted })
  const heads = name ? ['You', name, 'Gap'] : ['You']
  heads.forEach((head, index) => text(g, head, cols[index], y, { font: font(500, 28), color: C.muted, align: 'right' }))
  const row = (label: string, you: number | null, bench: number | null, bold: boolean): void => {
    y += rowHeight
    const weight = bold ? 700 : 500
    text(g, label, M + 36, y, { font: font(weight, 32) })
    text(g, signed(you), cols[0], y, { font: font(weight, 32), color: toned(you), align: 'right' })
    if (!name) return
    text(g, signed(bench), cols[1], y, { font: font(weight, 32), align: 'right' })
    const gap = you !== null && bench !== null ? you - bench : null
    text(g, signed(gap), cols[2], y, { font: font(weight, 32), color: toned(gap), align: 'right' })
  }
  for (const entry of rows) row(`${entry.year}${entry.toDate ? ' to date' : entry.partial ? ' (part)' : ''}`, entry.portfolio, name ? entry.benchmark : null, false)
  if (since) {
    g.strokeStyle = C.border
    g.lineWidth = 2
    g.beginPath(); g.moveTo(M + 36, y + 24); g.lineTo(W - M - 36, y + 24); g.stroke()
    row(since.annualised ? 'Yearly, since start' : 'Since the start', since.portfolio, name ? since.benchmark : null, true)
  }
}

export async function recordImage(years: Years, history: History, accountName: string | null): Promise<File> {
  await Promise.all([document.fonts.load(font(700, 40)), document.fonts.load(font(500, 40))]).catch(() => {})
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const g = canvas.getContext('2d')
  if (!g) throw new Error('This browser cannot draw the image.')
  g.fillStyle = C.bg
  g.fillRect(0, 0, W, H)
  g.textBaseline = 'alphabetic'
  const name = years.benchmark && years.since && years.since.benchmark !== null ? benchmarkName(years.benchmark) : null
  const since = years.since

  text(g, 'Wealthai', M, M + 40, { font: font(800, 40) })
  const today = new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
  text(g, today, W - M, M + 40, { font: font(500, 30), color: C.muted, align: 'right' })

  const eyebrow = `${accountName ?? 'My record'} · since ${since ? monthYear(since.from) : ''}`
  text(g, eyebrow, M, 210, { font: font(600, 36), color: C.muted })
  const big = signed(since?.portfolio ?? null)
  const bigWidth = text(g, big, M, 360, { font: font(800, 150), color: toned(since?.portfolio ?? null) })
  text(g, since?.annualised ? ' a year' : ' in all', M + bigWidth, 360, { font: font(500, 48), color: C.muted })
  if (name && since) {
    const lead = text(g, `${name} `, M, 430, { font: font(500, 40), color: C.muted })
    text(g, `${signed(since.benchmark)}${since.annualised ? ' a year' : ''}`, M + lead, 430, { font: font(700, 40) })
  }

  // The table sits above the note; the chart takes the height left.
  const tableTop = H - 110 - tableHeight(years)
  chart(g, history, 470, tableTop - 30 - 470, name)
  table(g, years, tableTop, name)

  const note = `Time-weighted returns in ${years.currency}${name ? `, ${name} with dividends reinvested` : ''}.`
  text(g, note, M, H - 56, { font: font(500, 26), color: C.muted })

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('The image could not be made.')
  return new File([blob], `wealthai-record-${new Date().toISOString().slice(0, 10)}.png`, { type: 'image/png' })
}
