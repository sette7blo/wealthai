// The yearly letter as a PDF to hand to the share sheet, for iPhone and iPad:
// an app opened from the Home Screen has no print window there. It has the
// page's look: an ink opening with the year and its figures, then the letter in
// a book face with its headings in the margin.
import { A4, pdfFile, pdfFont, PdfPage, US_LETTER, wrap, type FontMeasures, type PdfFont, type TextStyle } from '../shared/pdf.js'
import { letterBlocks, salutation } from './letter-text.js'

export interface LetterCell { label: string, value: string, tone: number }
export interface LetterParts { year: number, cells: LetterCell[], text: string, written: string, dated: string }
type Face = 'text' | 'italic' | 'display' | 'label'
export type LetterFonts = Record<Face, PdfFont>

const FACES: Face[] = ['text', 'italic', 'display', 'label']
// The light theme's ink and brass, and the dark theme's gain and loss on ink.
const C = { ink: '#15171c', paper: '#ffffff', muted: '#63655f', faint: '#a9aba6', rule: '#3a3d44', brass: '#8a5c0c', gilt: '#e3b35a', gain: '#5fc48a', loss: '#f07a6e' }
const SHIELD = ['M12 3 L18 5.4 L18 9.8 C18 13.5 15.4 16.4 12 17.5 C8.6 16.4 6 13.5 6 9.8 L6 5.4 Z', 'M3 20.5 C4.5 19.3 6 19.3 7.5 20.5 C9 21.7 10.5 21.7 12 20.5 C13.5 19.3 15 19.3 16.5 20.5 C18 21.7 19.5 21.7 21 20.5']

const EDGE = 54
const SIDE = 126
const COLUMN = EDGE + SIDE + 26
const OPENING = 252
const TOP = 66
const FOOT = 74
const LINE = 17.2

// iPhone and iPad: a touch screen, and a browser that says whether it runs from
// the Home Screen, which only Apple's does.
export const sharesPdf = (device: { maxTouchPoints: number } = navigator): boolean => 'standalone' in device && device.maxTouchPoints > 1

// North America prints on Letter, the rest on A4.
export const paper = (language: string): { width: number, height: number } => (/-(US|CA|MX)$/i.test(language) ? US_LETTER : A4)

let loading: Promise<LetterFonts> | null = null
export function letterFonts(): Promise<LetterFonts> {
  const get = async (path: string): Promise<Response> => {
    const response = await fetch(path)
    if (!response.ok) throw new Error(`${path}: ${response.status}`)
    return response
  }
  loading ??= (async () => {
    const [measures, ...files] = await Promise.all([
      get('/fonts/letter-fonts.json').then((response) => response.json() as Promise<Record<Face, FontMeasures>>),
      ...FACES.map((face) => get(`/fonts/letter-${face}.ttf`).then((response) => response.arrayBuffer()))
    ])
    return Object.fromEntries(FACES.map((face, at) => [face, pdfFont(measures[face], new Uint8Array(files[at]))])) as LetterFonts
  })()
  // Tried again the next time.
  loading.catch(() => { loading = null })
  return loading
}

// As few lines as the room allows, made as even as they go.
function balanced(text: string, style: TextStyle, room: number): number[][] {
  let lines = wrap(text, style, room)
  for (let narrower = room - 4; narrower > room / 2; narrower -= 4) {
    const next = wrap(text, style, narrower)
    if (next.length > lines.length) break
    lines = next
  }
  return lines
}

function opening(page: PdfPage, fonts: LetterFonts, { year, cells, written }: LetterParts): void {
  const small = { font: fonts.label, size: 9, color: C.faint }
  const right = page.width - EDGE
  page.box(0, 0, page.width, OPENING, C.ink)
  page.icon(SHIELD, EDGE - 5, 38, 34, C.gilt)
  page.text(written, right, 59, small, 'right')
  page.text(String(year), EDGE - 5, OPENING - 74, { font: fonts.display, size: 124, color: C.paper })
  page.text('Your year as an owner', EDGE, OPENING - 38, { font: fonts.italic, size: 19, color: C.gilt })
  // A short ledger beside the year, its last line level with the one under it.
  const left = right - 190
  cells.forEach((cell, at) => {
    const y = OPENING - 38 - (cells.length - 1 - at) * 38
    if (at) page.box(left, y - 26, right - left, 0.6, C.rule)
    page.text(cell.label, left, y, { ...small, size: 10 })
    page.text(cell.value, right, y, { font: fonts.display, size: 21, color: cell.tone ? cell.tone > 0 ? C.gain : C.loss : C.paper }, 'right')
  })
}

export function letterPages(parts: LetterParts, fonts: LetterFonts, size: { width: number, height: number }): PdfPage[] {
  const pages: PdfPage[] = []
  const bottom = size.height - FOOT
  const room = Math.min(size.width - EDGE - COLUMN, 372)
  const text: TextStyle = { font: fonts.text, size: 11.6, color: C.ink }
  const heading: TextStyle = { font: fonts.display, size: 13, color: C.ink }
  const small: TextStyle = { font: fonts.label, size: 8.4, color: C.muted }
  let page = new PdfPage(size.width, size.height)
  let y = OPENING + 34
  // Nothing on the page yet: space above is dropped.
  let fresh = false
  const turn = (): void => { page = new PdfPage(size.width, size.height); pages.push(page); y = TOP - LINE * 0.75; fresh = true }
  const gap = (space: number): void => { if (!fresh) y += space }
  pages.push(page)
  opening(page, fonts, parts)

  function lines(all: number[][], style: TextStyle, height: number, x: number, bullet = false): void {
    all.forEach((line, at) => {
      // No line of a paragraph alone at the foot or the head of a page.
      const together = all.length > 1 && (at === 0 || all.length - at === 2) ? 2 : 1
      if (y + together * height > bottom && !fresh) turn()
      y += height
      fresh = false
      if (bullet && at === 0) page.box(x - 14, y - 8.8, 3.4, 3.4, C.brass)
      page.text(line, x, y - height * 0.25, style)
    })
  }

  const { greeting, rest } = salutation(parts.text)
  if (greeting) {
    lines(wrap(greeting, { ...text, font: fonts.italic, size: 23 }, room), { ...text, font: fonts.italic, size: 23 }, 29, COLUMN)
    y += 4
  }
  let beside = 0
  for (const block of letterBlocks(rest)) {
    if (block.kind === 'heading') {
      const side = balanced(block.text, heading, SIDE)
      gap(26)
      // Its title and three lines of the section stay together.
      if (y + Math.max(side.length * 15.6, 3 * LINE) > bottom && !fresh) turn()
      side.forEach((line, at) => page.text(line, EDGE, y + LINE * 0.75 + at * 15.6, heading))
      beside = y + side.length * 15.6
      fresh = true
      continue
    }
    if (block.kind === 'list') for (const item of block.items) { gap(6); lines(wrap(item, text, room - 14), text, LINE, COLUMN + 14, true) }
    else { gap(9); lines(wrap(block.text, text, room), text, LINE, COLUMN) }
    // A title longer than its section keeps the next one off it.
    if (beside > y && beside < bottom) y = beside
    beside = 0
  }

  // The signature and what the letter is stay together.
  const note = wrap(parts.dated, small, room)
  if (y + 74 + note.length * 12.5 > bottom) turn()
  else y += 24
  page.icon(SHIELD, COLUMN - 4, y + 3, 30, C.brass)
  page.text('Omaha', COLUMN + 34, y + 25, { font: fonts.italic, size: 27, color: C.ink })
  y += 50
  for (const line of note) page.text(line, COLUMN, y += 12.5, small)

  pages.forEach((each, at) => {
    if (at) each.text(`Your ${parts.year} letter`, EDGE, size.height - 36, small)
    each.text(`${at + 1} of ${pages.length}`, size.width - EDGE, size.height - 36, small, 'right')
  })
  return pages
}

export const letterFile = (parts: LetterParts, fonts: LetterFonts, language: string): File =>
  new File([pdfFile(`Your ${parts.year} letter`, letterPages(parts, fonts, paper(language)))], `wealthai-letter-${parts.year}.pdf`, { type: 'application/pdf' })
