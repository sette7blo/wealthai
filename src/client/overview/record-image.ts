// The record as an image to share, the page Buffett's letters open with: the
// yearly return since the start next to the benchmark's, the growth of 100
// against it, and the years. Percentages only, whatever privacy says: a
// shared image travels. Light whatever the theme. instruction.md 10.1.
import { benchmarkName } from '../shared/benchmark-name.js'
import { percent } from '../shared/money.js'
import { C, H, M, W, card, font, lineCard, loadFonts, masthead, sheet, text, toFile, toned } from '../shared/share-canvas.js'
import type { History, Years } from '../shared/wealth-api.js'

const ROWS = 5
const signed = (value: number | null): string => percent(value, { signed: true })
export const monthYear = (date: string): string => new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { month: 'short', year: 'numeric', timeZone: 'UTC' })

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
  await loadFonts()
  const { canvas, g } = sheet()
  const name = years.benchmark && years.since && years.since.benchmark !== null ? benchmarkName(years.benchmark) : null
  const since = years.since
  masthead(g)

  const eyebrow = `${accountName ?? 'My record'} · since ${since ? monthYear(since.from) : ''}`
  text(g, eyebrow, M, 196, { font: font(600, 32), color: C.muted })
  const big = signed(since?.portfolio ?? null)
  const bigWidth = text(g, big, M, 300, { font: font(800, 96), color: toned(since?.portfolio ?? null) })
  text(g, since?.annualised ? ' a year' : ' in all', M + bigWidth, 300, { font: font(500, 36), color: C.muted })
  if (name && since) {
    const lead = text(g, `${name} `, M, 362, { font: font(500, 34), color: C.muted })
    text(g, `${signed(since.benchmark)}${since.annualised ? ' a year' : ''}`, M + lead, 362, { font: font(700, 34) })
  }

  // The table sits above the note; the chart takes the height left.
  const tableTop = H - 110 - tableHeight(years)
  const series = [{ values: history.points.map((point) => point.growth), color: C.you, width: 6, label: 'You' }]
  if (name && history.benchmark) series.push({ values: history.benchmark.growth, color: C.bench, width: 4, label: name })
  series.push({ values: history.points.map(() => 100), color: C.baseline, width: 2, label: 'Start', dashed: true } as typeof series[number])
  lineCard(g, 410, tableTop - 30 - 410, series, 'Growth of 100')
  table(g, years, tableTop, name)

  const note = `Time-weighted returns in ${years.currency}${name ? `, ${name} with dividends reinvested` : ''}.`
  text(g, note, M, H - 56, { font: font(500, 26), color: C.muted })
  return toFile(canvas, 'wealthai-record')
}
