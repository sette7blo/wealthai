// The shared asset card: 1080x608 (16:9, shown whole on X), light theme.
// The asset, your words, the price against your value, a few facts, and
// where they come from. instruction.md 10.3.
import { initials } from '../shared/asset-mark.js'
import { shortDate } from '../shared/money.js'
import { C, W, fitText, font, loadFonts, sheet, text, toFile, wrapText } from '../shared/share-canvas.js'
import type { CardContent } from './share-post.js'

export const CARD_HEIGHT = 608
const X = 72
const INNER = W - X * 2

// A fact's line under it is muted; only your value's says the price is below.
interface Stat { label: string, value: string, sub?: string, muted?: boolean }

// A row of figures in equal columns under a rule. The value size steps down
// from `max` until the widest value leaves a gap to the next column.
function statRow(g: CanvasRenderingContext2D, stats: Stat[], top: number, max: number, subColor: string, rule = true, left = X, width = INNER): void {
  if (!stats.length) return
  const column = width / stats.length
  const room = column - 32
  let size = max
  const widest = (): number => {
    g.font = font(700, size)
    return Math.max(...stats.map((stat) => g.measureText(stat.value).width))
  }
  while (size > 20 && widest() > room) size -= 2
  if (rule) {
    g.fillStyle = C.border
    g.fillRect(left, top - 36, width, 2)
  }
  stats.forEach((stat, i) => {
    const x = left + i * column
    g.font = font(500, 20)
    text(g, fitText(g, stat.label, room), x, top, { font: font(500, 20), color: C.muted })
    g.font = font(700, size)
    text(g, fitText(g, stat.value, room), x, top + size + 10, { font: font(700, size) })
    if (stat.sub) {
      g.font = font(600, 20)
      text(g, fitText(g, stat.sub, room), x, top + size + 42, { font: font(600, 20), color: stat.muted ? C.muted : subColor })
    }
  })
}

// The checklist down the right: the count, then each test with a filled
// mark for passed, an empty one for failed, a dash for unknown.
const CHECK_WIDTH = 470
// A box marked like a school test: a green check, an X, or a dash.
function checkBoxMark(g: CanvasRenderingContext2D, passed: boolean | null, x: number, top: number): void {
  const size = 20
  g.lineWidth = 2
  g.strokeStyle = passed === null ? C.baseline : C.muted
  g.beginPath()
  g.roundRect(x, top, size, size, 3)
  g.stroke()
  g.lineWidth = 3
  g.lineCap = 'round'
  g.lineJoin = 'round'
  g.strokeStyle = passed === true ? C.gain : passed === false ? C.loss : C.muted
  g.beginPath()
  if (passed === true) {
    g.moveTo(x + 4.5, top + 10.5); g.lineTo(x + 8.5, top + 14.5); g.lineTo(x + 15.5, top + 6)
  } else if (passed === false) {
    g.moveTo(x + 6, top + 6); g.lineTo(x + 14, top + 14); g.moveTo(x + 14, top + 6); g.lineTo(x + 6, top + 14)
  } else {
    g.moveTo(x + 6, top + 10); g.lineTo(x + 14, top + 10)
  }
  g.stroke()
}

// The checklist down the right: each stage by name, its tests marked with
// their figures, subtle, on the right.
function checklistPanel(g: CanvasRenderingContext2D, list: NonNullable<CardContent['checklist']>, top: number): void {
  const x = W - X - CHECK_WIDTH
  let y = top
  for (const stage of list.stages) {
    text(g, stage.label, x, y, { font: font(600, 20), color: C.muted })
    y += 32
    for (const test of stage.tests) {
      checkBoxMark(g, test.passed, x, y - 18)
      g.font = font(400, 19)
      const figureWidth = g.measureText(test.figure).width
      text(g, test.figure, W - X, y, { font: font(400, 19), color: C.muted, align: 'right' })
      g.font = font(500, 22)
      text(g, fitText(g, test.label, CHECK_WIDTH - 32 - figureWidth - 16), x + 32, y, { font: font(500, 22), color: test.passed === null ? C.muted : C.text })
      y += 32
    }
    y += 14
  }
}

// Figures in two columns: a muted name over its value.
function factGrid(g: CanvasRenderingContext2D, facts: Stat[], left: number, top: number, width: number): void {
  const column = width / 2
  facts.forEach((fact, i) => {
    const x = left + (i % 2) * column
    const y = top + Math.floor(i / 2) * 68
    g.font = font(500, 19)
    text(g, fitText(g, fact.label, column - 24), x, y, { font: font(500, 19), color: C.muted })
    text(g, fact.value, x, y + 34, { font: font(700, 28) })
  })
}

async function mark(g: CanvasRenderingContext2D, logo: string | null, symbol: string, x: number, y: number, size: number): Promise<void> {
  g.save()
  g.beginPath()
  g.roundRect(x, y, size, size, 14)
  g.fillStyle = '#e9e9e4'
  g.fill()
  g.clip()
  let drawn = false
  if (logo) {
    try {
      const image = new Image()
      image.src = logo
      await image.decode()
      g.fillStyle = C.surface
      g.fillRect(x, y, size, size)
      g.drawImage(image, x + 6, y + 6, size - 12, size - 12)
      drawn = true
    } catch { /* initials below */ }
  }
  g.restore()
  if (!drawn) text(g, initials(symbol), x + size / 2, y + size / 2 + 9, { font: font(700, 24), color: C.muted, align: 'center' })
}

export async function assetCardImage(content: CardContent, logo: string | null): Promise<File> {
  await loadFonts()
  const { canvas, g } = sheet(CARD_HEIGHT)
  g.beginPath()
  g.roundRect(28, 28, W - 56, CARD_HEIGHT - 56, 24)
  g.fillStyle = C.surface
  g.fill()
  g.strokeStyle = C.border
  g.lineWidth = 2
  g.stroke()

  // The asset and what the card is.
  await mark(g, logo, content.symbol, X, 68, 60)
  // Without your words the card says only where the asset stands for you.
  const heading = content.thesis ? (content.held ? 'Why I own it' : 'Why I would buy it') : content.held ? 'In my portfolio' : content.watched ? 'On my watchlist' : ''
  g.font = font(600, 24)
  const headingWidth = g.measureText(heading).width
  text(g, heading, W - X, 100, { font: font(600, 24), color: C.accent, align: 'right' })
  text(g, content.symbol, X + 80, 96, { font: font(800, 38) })
  g.font = font(500, 22)
  text(g, fitText(g, content.name, INNER - 80 - headingWidth - 32), X + 80, 126, { font: font(500, 22), color: C.muted })

  // Your words, with a rule down the side as a quotation (beside the
  // checklist, further down).
  let y = 200
  if (content.thesis && !content.checklist) {
    const lines = wrapText(g, content.thesis, font(400, 28), INNER - 28, 5)
    g.fillStyle = C.accent
    g.fillRect(X, y - 30, 4, lines.length * 40 + 6)
    lines.forEach((line, i) => text(g, line, X + 28, y + i * 40, { font: font(400, 28) }))
    y += lines.length * 40 + 44
  }

  // The price, your value against it, then the facts.
  const own: Stat[] = []
  const list = content.checklist
  if (content.price) own.push({ label: 'Price', value: content.price })
  if (content.value) own.push({ label: 'My value', value: content.value, sub: content.margin ? `price ${content.margin.gap} ${content.margin.below ? 'below' : 'above'}` : undefined })
  const subColor = content.margin?.below ? C.text : C.muted
  const facts: Stat[] = content.facts.map((fact) => ({ ...fact, muted: true }))
  if (list) {
    // The checklist takes the right, each test with its figure, and stands
    // for the facts; your words and the price share the left.
    const width = INNER - CHECK_WIDTH - 56
    checklistPanel(g, list, 196)
    let top = facts.length ? 228 : 250
    if (content.thesis) {
      const lines = wrapText(g, content.thesis, font(400, 26), width - 28, own.length ? 4 : 7)
      g.fillStyle = C.accent
      g.fillRect(X, 170, 4, lines.length * 36 + 6)
      lines.forEach((line, i) => text(g, line, X + 28, 196 + i * 36, { font: font(400, 26) }))
      top = Math.max(196 + lines.length * 36 + 72, 400)
    }
    statRow(g, own, top, content.thesis ? 32 : 48, subColor, Boolean(content.thesis), X, width)
    // Under the price, the figures the tests do not show, when there is room.
    if (!content.thesis && facts.length) {
      g.fillStyle = C.border
      g.fillRect(X, 352, width - 32, 2)
      factGrid(g, facts, X, 392, width)
    }
  } else if (content.thesis) {
    // Under your words, one row of every figure.
    // The last facts give way until every line under a figure ("price X%
    // below", "owner earnings X%") fits its column.
    const top = Math.max(y, 400)
    const row: Stat[] = [...own, ...facts]
    g.font = font(600, 20)
    const subWidth = Math.max(0, ...row.map((stat) => (stat.sub ? g.measureText(stat.sub).width : 0)))
    while (row.length > own.length + 1 && subWidth > INNER / row.length - 32) row.pop()
    statRow(g, row, top, 32, subColor)
  } else if (own.length && content.facts.length) {
    // Without your words, the price and your value lead, the facts below.
    statRow(g, own, 250, 56, subColor)
    statRow(g, facts, 410, 36, subColor, false)
  } else {
    statRow(g, [...own, ...facts], 290, 48, subColor)
  }

  // When, from where, and what it is not.
  const footY = CARD_HEIGHT - 60
  const today = shortDate(new Date().toISOString().slice(0, 10))
  const note = [today + '.', content.source ? `Figures from ${content.source}.` : '', 'My notes, not advice.'].filter(Boolean).join(' ')
  text(g, note, X, footY, { font: font(500, 20), color: C.muted })
  text(g, 'Wealthai', W - X, footY, { font: font(800, 26), align: 'right' })
  return toFile(canvas, content.symbol.replace(/[^A-Za-z0-9]+/g, '-').toLowerCase())
}
