// The shared comparison: 1080 wide, as tall as its rows, light theme. The
// companies across the top, a row a figure, the best of a row in bold.
// instruction.md 10.12.
import { shortDate } from '../shared/money.js'
import { C, W, drawLogo, fitText, font, loadFonts, sheet, text, toFile, wrapText } from '../shared/share-canvas.js'
import type { CompareCard } from './compare-card.js'

const X = 72
const INNER = W - X * 2
const LABELS = 270
const GAP = 20
const HEAD = 252
const GROUP = 56
const ROW = 46
const SUB = 24
const FOOT = 92

export async function compareCardImage(card: CompareCard, logos: Array<string | null>): Promise<File> {
  await loadFonts()
  const rowHeight = (row: CompareCard['groups'][number]['rows'][number]): number => ROW + (row.cells.some((cell) => cell.sub) ? SUB : 0)
  const height = HEAD + card.groups.reduce((sum, group) => sum + GROUP + group.rows.reduce((total, row) => total + rowHeight(row), 0), 0) + FOOT
  const { canvas, g } = sheet(height)
  g.beginPath()
  g.roundRect(28, 28, W - 56, height - 56, 24)
  g.fillStyle = C.surface
  g.fill()
  g.strokeStyle = C.border
  g.lineWidth = 2
  g.stroke()

  // The corner says what this is; each company heads its column.
  const column = (INNER - LABELS) / card.companies.length
  const room = column - GAP
  const right = (i: number): number => X + LABELS + (i + 1) * column
  text(g, 'Side by side', X, 104, { font: font(800, 34) })
  wrapText(g, card.span, font(500, 20), LABELS - GAP, 3).forEach((line, i) => text(g, line, X, 138 + i * 27, { font: font(500, 20), color: C.muted }))
  for (const [i, company] of card.companies.entries()) {
    await drawLogo(g, logos[i], company.symbol, right(i) - 60, 66, 60)
    g.beginPath()
    g.roundRect(right(i) - 59, 67, 58, 58, 13)
    g.strokeStyle = C.border
    g.stroke()
    let size = 30
    g.font = font(800, size)
    while (size > 20 && g.measureText(company.symbol).width > room) g.font = font(800, size -= 2)
    text(g, fitText(g, company.symbol, room), right(i), 166, { font: font(800, size), align: 'right' })
    wrapText(g, company.name, font(500, 18), room, 2).forEach((line, n) => text(g, line, right(i), 194 + n * 23, { font: font(500, 18), color: C.muted, align: 'right' }))
  }

  // One size for every figure, so a column reads as one.
  const cells = card.groups.flatMap((group) => group.rows.flatMap((row) => row.cells))
  let size = 27
  const widest = (): number => Math.max(...cells.map((cell) => {
    g.font = font(cell.best ? 800 : 500, size)
    return g.measureText(cell.text).width
  }))
  while (size > 18 && widest() > room) size -= 1

  let y = HEAD
  for (const group of card.groups) {
    g.fillStyle = C.border
    g.fillRect(X, y - 14, INNER, 2)
    text(g, group.label, X, y + 24, { font: font(600, 20), color: C.accent })
    y += GROUP
    for (const row of group.rows) {
      g.font = font(500, 22)
      text(g, fitText(g, row.label, LABELS + 4), X, y + 12, { font: font(500, 22), color: C.muted })
      row.cells.forEach((cell, i) => {
        text(g, cell.text, right(i), y + 12, { font: font(cell.best ? 800 : 500, size), align: 'right' })
        if (cell.sub) text(g, cell.sub, right(i), y + 36, { font: font(500, 18), color: C.muted, align: 'right' })
      })
      y += rowHeight(row)
    }
  }

  const today = shortDate(new Date().toISOString().slice(0, 10))
  text(g, `${today}. Bold is the best in its row. My notes, not advice.`, X, height - 60, { font: font(500, 20), color: C.muted })
  text(g, 'Wealthai', W - X, height - 60, { font: font(800, 26), align: 'right' })
  return toFile(canvas, card.companies.map((company) => company.symbol.replace(/[^A-Za-z0-9]+/g, '-').toLowerCase()).join('-vs-'))
}
