// The drawing kit for shared images: a 1080x1350 sheet in the light theme's
// colours (app/styles/tokens.css), fixed so a dark device still shares a
// light image, with Archivo text and white cards.
import { initials } from './asset-mark.js'

export const W = 1080
export const H = 1350
export const M = 60
export const C = { bg: '#f3f3f0', surface: '#ffffff', border: '#deded8', text: '#15171c', muted: '#63655f', accent: '#8a5c0c', gain: '#1d7444', loss: '#b0342b', you: '#257de0', bench: '#f47230', baseline: '#a3a39b' }

export const font = (weight: number, size: number): string => `${weight} ${size}px Archivo, ui-sans-serif, system-ui, sans-serif`
export const toned = (value: number | null): string => (value === null || Math.abs(value) < 0.0005 ? C.text : value > 0 ? C.gain : C.loss)

// An SVG drawn onto the sheet at a size, as an image.
export async function drawSvg(g: CanvasRenderingContext2D, svg: SVGSVGElement, x: number, y: number, width: number, height: number): Promise<void> {
  svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  svg.setAttribute('width', String(width))
  svg.setAttribute('height', String(height))
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }))
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    g.drawImage(image, x, y, width, height)
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function text(g: CanvasRenderingContext2D, value: string, x: number, y: number, style: { font: string, color?: string, align?: CanvasTextAlign }): number {
  g.font = style.font
  g.fillStyle = style.color ?? C.text
  g.textAlign = style.align ?? 'left'
  g.fillText(value, x, y)
  return g.measureText(value).width
}

// Shortens text with an ellipsis instead of squeezing it to fit.
export function fitText(g: CanvasRenderingContext2D, value: string, maxWidth: number): string {
  if (g.measureText(value).width <= maxWidth) return value
  let cut = value
  while (cut.length > 1 && g.measureText(`${cut}…`).width > maxWidth) cut = cut.slice(0, -1)
  return `${cut.trimEnd()}…`
}

// Breaks text into at most maxLines lines, keeping its own line breaks; the
// last line ends with an ellipsis when the text is cut.
export function wrapText(g: CanvasRenderingContext2D, value: string, style: string, maxWidth: number, maxLines: number): string[] {
  g.font = style
  const lines: string[] = []
  const paragraphs = value.split(/\n+/).map((part) => part.trim()).filter(Boolean)
  for (const [p, paragraph] of paragraphs.entries()) {
    const words = paragraph.split(/\s+/)
    let current = ''
    for (let i = 0; i < words.length; i++) {
      const next = current ? `${current} ${words[i]}` : words[i]
      if (g.measureText(next).width <= maxWidth || !current) {
        current = next
        continue
      }
      if (lines.length === maxLines - 1) return [...lines, fitText(g, `${current} ${words.slice(i).join(' ')}`, maxWidth)]
      lines.push(current)
      current = words[i]
    }
    if (lines.length === maxLines - 1 && p < paragraphs.length - 1) return [...lines, fitText(g, `${current} ${paragraphs.slice(p + 1).join(' ')}`, maxWidth)]
    lines.push(fitText(g, current, maxWidth))
    if (lines.length === maxLines) break
  }
  return lines
}

// An asset's logo on a rounded tile, or its initials.
export async function drawLogo(g: CanvasRenderingContext2D, logo: string | null, symbol: string, x: number, y: number, size: number): Promise<void> {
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

export function sheet(height = H): { canvas: HTMLCanvasElement, g: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = height
  const g = canvas.getContext('2d')
  if (!g) throw new Error('This browser cannot draw the image.')
  g.fillStyle = C.bg
  g.fillRect(0, 0, W, height)
  g.textBaseline = 'alphabetic'
  return { canvas, g }
}

// The mark and the date across the top.
export function masthead(g: CanvasRenderingContext2D): void {
  text(g, 'Wealthai', M, M + 40, { font: font(800, 40) })
  const today = new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
  text(g, today, W - M, M + 40, { font: font(500, 30), color: C.muted, align: 'right' })
}

export async function loadFonts(): Promise<void> {
  await Promise.all([document.fonts.load(font(800, 40)), document.fonts.load(font(500, 40))]).catch(() => {})
}

export async function toFile(canvas: HTMLCanvasElement, name: string): Promise<File> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('The image could not be made.')
  return new File([blob], `${name}-${new Date().toISOString().slice(0, 10)}.png`, { type: 'image/png' })
}
