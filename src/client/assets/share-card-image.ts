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

interface Stat { label: string, value: string, sub?: string }

// A row of figures in equal columns under a rule. The value size steps down
// from `max` until the widest value leaves a gap to the next column.
function statRow(g: CanvasRenderingContext2D, stats: Stat[], top: number, max: number, subColor: string, rule = true): void {
  if (!stats.length) return
  const column = INNER / stats.length
  const room = column - 32
  let size = max
  const widest = (): number => {
    g.font = font(700, size)
    return Math.max(...stats.map((stat) => g.measureText(stat.value).width))
  }
  while (size > 20 && widest() > room) size -= 2
  if (rule) {
    g.fillStyle = C.border
    g.fillRect(X, top - 36, INNER, 2)
  }
  stats.forEach((stat, i) => {
    const x = X + i * column
    g.font = font(500, 20)
    text(g, fitText(g, stat.label, room), x, top, { font: font(500, 20), color: C.muted })
    g.font = font(700, size)
    text(g, fitText(g, stat.value, room), x, top + size + 10, { font: font(700, size) })
    if (stat.sub) {
      g.font = font(600, 20)
      text(g, fitText(g, stat.sub, room), x, top + size + 42, { font: font(600, 20), color: subColor })
    }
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

  // Your words, with a rule down the side as a quotation.
  let y = 200
  if (content.thesis) {
    const lines = wrapText(g, content.thesis, font(400, 28), INNER - 28, 5)
    g.fillStyle = C.accent
    g.fillRect(X, y - 30, 4, lines.length * 40 + 6)
    lines.forEach((line, i) => text(g, line, X + 28, y + i * 40, { font: font(400, 28) }))
    y += lines.length * 40 + 44
  }

  // The price, your value against it, then the facts.
  const own: Stat[] = []
  if (content.price) own.push({ label: 'Price', value: content.price })
  if (content.value) own.push({ label: 'My value', value: content.value, sub: content.margin ? `price ${content.margin.gap} ${content.margin.below ? 'below' : 'above'}` : undefined })
  const subColor = content.margin?.below ? C.text : C.muted
  if (content.thesis) {
    // Under your words, one row of every figure.
    // The last facts give way until "price X% below" fits its column.
    const top = Math.max(y, 400)
    const row: Stat[] = [...own, ...content.facts]
    g.font = font(600, 20)
    const subWidth = Math.max(0, ...row.map((stat) => (stat.sub ? g.measureText(stat.sub).width : 0)))
    while (row.length > own.length + 1 && subWidth > INNER / row.length - 32) row.pop()
    statRow(g, row, top, 32, subColor)
  } else if (own.length && content.facts.length) {
    // Without your words, the price and your value lead, the facts below.
    statRow(g, own, 250, 56, subColor)
    statRow(g, content.facts, 410, 36, subColor, false)
  } else {
    statRow(g, [...own, ...content.facts], 290, 48, subColor)
  }

  // When, from where, and what it is not.
  const footY = CARD_HEIGHT - 60
  const today = shortDate(new Date().toISOString().slice(0, 10))
  const note = [today + '.', content.source ? `Figures from ${content.source}.` : '', 'My notes, not advice.'].filter(Boolean).join(' ')
  text(g, note, X, footY, { font: font(500, 20), color: C.muted })
  text(g, 'Wealthai', W - X, footY, { font: font(800, 26), align: 'right' })
  return toFile(canvas, content.symbol.replace(/[^A-Za-z0-9]+/g, '-').toLowerCase())
}
