// Text on pages, as a PDF made on the device: headings, paragraphs, lists and a
// row of figures. It uses the Helvetica every PDF reader has, so nothing is
// embedded and the text can be selected. Pure, so it is tested without a page.

export type PdfColor = [number, number, number]

export interface PdfText {
  kind: 'text'
  text: string
  size: number
  bold?: boolean
  color?: PdfColor
  // Space above, in points; none at the top of a page.
  before?: number
  bullet?: boolean
  // Stays on the page of what follows, as a heading does.
  withNext?: boolean
}

export interface PdfCells {
  kind: 'cells'
  before?: number
  cells: { label: string, value: string, color?: PdfColor }[]
}

export type PdfItem = PdfText | PdfCells

export const A4 = { width: 595, height: 842 }
export const US_LETTER = { width: 612, height: 792 }

const MARGIN = 62
const LEADING = 1.45
const INDENT = 14
const INK: PdfColor = [0.07, 0.07, 0.07]
const GREY: PdfColor = [0.33, 0.33, 0.33]
const CELL = { label: 9, value: 15, height: 34, gap: 30 }

// Advance widths of bytes 32 to 255 in Windows-1252, in thousandths of the size.
const widths = (list: string): number[] => list.split(' ').map(Number)
const REGULAR = widths(
  '278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 ' +
  '278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 ' +
  '611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 ' +
  '556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584 0 556 1000 222 556 333 1000 556 556 ' +
  '333 1000 667 333 1000 1000 611 1000 1000 222 222 333 333 350 556 1000 333 1000 500 333 944 1000 500 667 ' +
  '278 333 556 556 556 556 260 556 333 737 370 556 584 0 737 552 400 549 333 333 333 576 537 333 333 333 ' +
  '365 556 834 834 834 611 667 667 667 667 667 667 1000 722 667 667 667 667 278 278 278 278 722 722 778 778 ' +
  '778 778 778 584 778 722 722 722 722 667 667 611 556 556 556 556 556 556 889 500 556 556 556 556 278 278 ' +
  '278 278 556 556 556 556 556 556 556 549 611 556 556 556 556 500 556 500')
const BOLD = widths(
  '278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 ' +
  '333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 ' +
  '611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 ' +
  '611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584 0 556 1000 278 556 500 1000 556 556 ' +
  '333 1000 667 333 1000 1000 611 1000 1000 278 278 500 500 350 556 1000 333 1000 556 333 944 1000 500 667 ' +
  '278 333 556 556 556 556 280 556 333 737 370 556 584 0 737 552 400 549 333 333 333 576 556 333 333 333 ' +
  '365 556 834 834 834 611 722 722 722 722 722 722 1000 722 667 667 667 667 278 278 278 278 722 722 778 778 ' +
  '778 778 778 584 778 722 722 722 722 667 667 611 556 556 556 556 556 556 889 556 556 556 556 556 278 278 ' +
  '278 278 611 611 611 611 611 611 611 549 611 611 611 611 611 556 611 556')

// Windows-1252 differs from Unicode only from 0x80 to 0x9f.
const HIGH = '\u20ac\0\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\0\u017d\0\0\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\0\u017e\u0178'
const PLAIN: Record<string, string> = { '\u2212': '\u2013', '\u2010': '-', '\u2011': '-', '\u2192': '->', '\u2264': '<=', '\u2265': '>=', '\u2248': '~' }

function byteOf(character: string): number | null {
  const code = character.codePointAt(0)!
  if ((code >= 32 && code < 127) || (code >= 160 && code < 256)) return code
  const at = code ? HIGH.indexOf(character) : -1
  return at < 0 ? null : 0x80 + at
}

// The bytes the font has for a text: a letter it lacks loses its accent, and
// what it cannot show at all is a question mark.
export function encode(text: string): number[] {
  const out: number[] = []
  for (const character of text.normalize('NFC').replace(/[\u200b-\u200d\u2060\ufeff\ufe0f]/g, '').replace(/\s+/g, ' ')) {
    const own = byteOf(character)
    if (own !== null) { out.push(own); continue }
    const simpler = PLAIN[character] ?? character.normalize('NFKD').replace(/\p{M}/gu, '')
    const bytes = [...simpler].map(byteOf)
    out.push(...(bytes.length && bytes.every((byte) => byte !== null) ? bytes as number[] : [63]))
  }
  return out
}

const measure = (bytes: number[], size: number, bold = false): number =>
  bytes.reduce((sum, byte) => sum + ((bold ? BOLD : REGULAR)[byte - 32] ?? 0), 0) * size / 1000

// Lines no wider than the page; a word longer than a line is cut.
export function wrap(text: string, size: number, bold: boolean, room: number): number[][] {
  const lines: number[][] = []
  let line: number[] = []
  let word: number[] = []
  const place = (): void => {
    if (!word.length) return
    const joined = line.length ? [...line, 32, ...word] : word
    if (measure(joined, size, bold) <= room) line = joined
    else {
      if (line.length) lines.push(line)
      line = []
      for (const byte of word) {
        if (line.length && measure([...line, byte], size, bold) > room) { lines.push(line); line = [] }
        line.push(byte)
      }
    }
    word = []
  }
  for (const byte of encode(text)) {
    if (byte === 32) place()
    else word.push(byte)
  }
  place()
  if (line.length) lines.push(line)
  return lines
}

const literal = (bytes: number[]): string => bytes.map((byte) => (byte === 40 || byte === 41 || byte === 92
  ? `\\${String.fromCharCode(byte)}`
  : byte < 127 ? String.fromCharCode(byte) : `\\${byte.toString(8).padStart(3, '0')}`)).join('')

const draw = (bytes: number[], x: number, y: number, size: number, bold: boolean, color: PdfColor): string =>
  `BT /${bold ? 'B' : 'R'} ${size} Tf ${color.join(' ')} rg ${x.toFixed(2)} ${y.toFixed(2)} Td (${literal(bytes)}) Tj ET`

function layOut(items: PdfItem[], page: { width: number, height: number }): string[][] {
  const pages: string[][] = [[]]
  const top = page.height - MARGIN
  const room = page.width - 2 * MARGIN
  let y = top
  const turn = (): void => { pages.push([]); y = top }
  const gapAbove = (before = 0): void => { if (y < top) y -= before }
  const linesOf = (item: PdfText): number[][] => wrap(item.text, item.size, item.bold ?? false, room - (item.bullet ? INDENT : 0))

  items.forEach((item, index) => {
    if (item.kind === 'cells') {
      gapAbove(item.before)
      if (y - CELL.height < MARGIN) turn()
      let x = MARGIN
      for (const cell of item.cells) {
        const label = encode(cell.label)
        const value = encode(cell.value)
        pages.at(-1)!.push(draw(label, x, y - CELL.label, CELL.label, false, GREY), draw(value, x, y - 28, CELL.value, true, cell.color ?? INK))
        x += Math.max(measure(label, CELL.label), measure(value, CELL.value, true)) + CELL.gap
      }
      y -= CELL.height
      pages.at(-1)!.push(`0.73 0.73 0.73 RG 0.5 w ${MARGIN} ${(y - 6).toFixed(2)} m ${page.width - MARGIN} ${(y - 6).toFixed(2)} l S`)
      y -= 6
      return
    }
    const lines = linesOf(item)
    const height = item.size * LEADING
    gapAbove(item.before)
    // A heading needs two lines of what follows under it.
    const next = items[index + 1]
    const needed = item.withNext && next?.kind === 'text'
      ? lines.length * height + (next.before ?? 0) + Math.min(2, linesOf(next).length) * next.size * LEADING
      : 0
    if (needed && y - needed < MARGIN) turn()
    lines.forEach((line, at) => {
      // No line of a paragraph alone at the foot or the head of a page.
      const left = lines.length - at
      const pair = lines.length > 1 && (at === 0 || left === 2) ? 2 : 1
      if (y - pair * height < MARGIN && y < top) turn()
      y -= height
      const base = y + (height - item.size) / 2 + item.size * 0.2
      const x = MARGIN + (item.bullet ? INDENT : 0)
      if (item.bullet && at === 0) pages.at(-1)!.push(draw([0x95], MARGIN + 2, base, item.size, false, item.color ?? INK))
      pages.at(-1)!.push(draw(line, x, base, item.size, item.bold ?? false, item.color ?? INK))
    })
  })
  return pages
}

const utf16 = (text: string): string => `<FEFF${[...Array(text.length).keys()].map((at) => text.charCodeAt(at).toString(16).padStart(4, '0')).join('')}>`

export function textPdf({ title, items, page = A4 }: { title: string, items: PdfItem[], page?: { width: number, height: number } }): Uint8Array<ArrayBuffer> {
  const pages = layOut(items, page)
  // 1 catalog, 2 page tree, 3 and 4 fonts, 5 title, then a page and its text each.
  const font = (name: string): string => `<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, at) => `${6 + at * 2} 0 R`).join(' ')}] >>`,
    font('Helvetica'), font('Helvetica-Bold'),
    `<< /Title ${utf16(title)} /Creator (Wealthai) >>`
  ]
  pages.forEach((commands, at) => {
    const foot = encode(`${at + 1} of ${pages.length}`)
    const content = [...commands, ...(pages.length > 1 ? [draw(foot, page.width - MARGIN - measure(foot, 9), MARGIN / 2, 9, false, GREY)] : [])].join('\n')
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${page.width} ${page.height}] /Resources << /Font << /R 3 0 R /B 4 0 R >> >> /Contents ${7 + at * 2} 0 R >>`,
      `<< /Length ${content.length} >>\nstream\n${content}\nendstream`)
  })
  // Everything written is ASCII, so a character is a byte and offsets hold.
  let file = '%PDF-1.4\n'
  const offsets = objects.map((body, at) => {
    const offset = file.length
    file += `${at + 1} 0 obj\n${body}\nendobj\n`
    return offset
  })
  const start = file.length
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}`
  file += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${start}\n%%EOF\n`
  return new TextEncoder().encode(file) as Uint8Array<ArrayBuffer>
}
