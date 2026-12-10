// The drawing kit for shared images: a 1080x1350 sheet in the light theme's
// colours (app/styles/tokens.css), fixed so a dark device still shares a
// light image, with Archivo text and white cards.
export const W = 1080
export const H = 1350
export const M = 60
export const C = { bg: '#f3f3f0', surface: '#ffffff', border: '#deded8', text: '#15171c', muted: '#63655f', gain: '#1d7444', loss: '#b0342b', you: '#257de0', bench: '#f47230', baseline: '#a3a39b' }

export const font = (weight: number, size: number): string => `${weight} ${size}px Archivo, ui-sans-serif, system-ui, sans-serif`
export const toned = (value: number | null): string => (value === null || Math.abs(value) < 0.0005 ? C.text : value > 0 ? C.gain : C.loss)

export interface Series { values: Array<number | null>, color: string, width: number, label: string, dashed?: boolean }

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

export function card(g: CanvasRenderingContext2D, y: number, height: number): void {
  g.fillStyle = C.surface
  g.strokeStyle = C.border
  g.lineWidth = 2
  g.beginPath()
  g.roundRect(M, y, W - 2 * M, height, 28)
  g.fill()
  g.stroke()
}

export function text(g: CanvasRenderingContext2D, value: string, x: number, y: number, style: { font: string, color?: string, align?: CanvasTextAlign }): number {
  g.font = style.font
  g.fillStyle = style.color ?? C.text
  g.textAlign = style.align ?? 'left'
  g.fillText(value, x, y)
  return g.measureText(value).width
}

// Lines on one scale in a card, with a legend of swatches and a title at the
// right; no axis, so no figure is read off it. The first series is drawn last,
// on top.
export function lineCard(g: CanvasRenderingContext2D, top: number, height: number, series: Series[], title: string): void {
  card(g, top, height)
  const left = M + 36
  const right = W - M - 36
  const plotTop = top + 90
  const plotBottom = top + height - 40
  const all = series.flatMap((entry) => entry.values).filter((value): value is number => value !== null && Number.isFinite(value))
  if (!all.length) return
  const low = Math.min(...all)
  const high = Math.max(...all)
  const pad = (high - low) * 0.08 || 1
  const count = Math.max(...series.map((entry) => entry.values.length))
  const y = (value: number): number => plotBottom - ((value - (low - pad)) / (high - low + 2 * pad)) * (plotBottom - plotTop)
  const x = (index: number): number => left + (index / Math.max(1, count - 1)) * (right - left)
  for (const entry of [...series].reverse()) {
    g.strokeStyle = entry.color
    g.lineWidth = entry.width
    g.lineJoin = 'round'
    g.setLineDash(entry.dashed ? [10, 10] : [])
    g.beginPath()
    let started = false
    entry.values.forEach((value, index) => {
      if (value === null || !Number.isFinite(value)) return
      if (started) g.lineTo(x(index), y(value))
      else { g.moveTo(x(index), y(value)); started = true }
    })
    g.stroke()
  }
  g.setLineDash([])
  let at = left
  for (const entry of series) {
    g.fillStyle = entry.color
    if (entry.dashed) for (let dash = 0; dash < 36; dash += 14) g.fillRect(at + dash, top + 44, 8, 4)
    else g.fillRect(at, top + 44, 36, 6)
    at += 50 + text(g, entry.label, at + 50, top + 54, { font: font(500, 28), color: C.muted }) + 40
  }
  text(g, title, right, top + 54, { font: font(500, 28), color: C.muted, align: 'right' })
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
