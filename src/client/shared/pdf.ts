// PDFs made on the device, with their fonts inside and the text selectable: what
// a page is drawn with, and the file. What goes where is the caller's. Pure, so
// it is tested without a page.

export type PdfColor = string

// A TrueType font cut down to Windows-1252, with its measures in thousandths of
// the size: widths of bytes 32 to 255, and kerning as { "-40": "ToTa" }.
export interface FontMeasures {
  name: string
  widths: number[]
  kern: Record<string, string>
  box: number[]
  ascent: number
  descent: number
  cap: number
  italic: number
}
export interface PdfFont extends FontMeasures { file: Uint8Array, pairs: Map<number, number> }
export interface TextStyle { font: PdfFont, size: number, color: PdfColor }

export const A4 = { width: 595, height: 842 }
export const US_LETTER = { width: 612, height: 792 }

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


export function pdfFont(measures: FontMeasures, file: Uint8Array): PdfFont {
  const pairs = new Map<number, number>()
  for (const [amount, text] of Object.entries(measures.kern)) {
    for (let at = 0; at + 1 < text.length; at += 2) pairs.set(byteOf(text[at])! * 256 + byteOf(text[at + 1])!, Number(amount))
  }
  return { ...measures, file, pairs }
}

export const measure = (bytes: number[], { font, size }: TextStyle): number =>
  bytes.reduce((sum, byte, at) => sum + (font.widths[byte - 32] ?? 0) + (at ? font.pairs.get(bytes[at - 1] * 256 + byte) ?? 0 : 0), 0) * size / 1000

// Lines no wider than the room; a word longer than a line is cut.
export function wrap(text: string, style: TextStyle, room: number): number[][] {
  const lines: number[][] = []
  let line: number[] = []
  let word: number[] = []
  const place = (): void => {
    if (!word.length) return
    const joined = line.length ? [...line, 32, ...word] : word
    if (measure(joined, style) <= room) line = joined
    else {
      if (line.length) lines.push(line)
      line = []
      for (const byte of word) {
        if (line.length && measure([...line, byte], style) > room) { lines.push(line); line = [] }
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

const rgb = (color: PdfColor): string => [1, 3, 5].map((at) => (parseInt(color.slice(at, at + 2), 16) / 255).toFixed(3)).join(' ')
const at2 = (value: number): string => value.toFixed(2)
const literal = (byte: number): string => (byte === 40 || byte === 41 || byte === 92
  ? `\\${String.fromCharCode(byte)}`
  : byte < 127 ? String.fromCharCode(byte) : `\\${byte.toString(8).padStart(3, '0')}`)

// One page. Distances are points from its top left corner; text sits on `y`.
export class PdfPage {
  readonly commands: string[] = []
  readonly fonts = new Set<PdfFont>()
  constructor(readonly width: number, readonly height: number) {}

  text(value: string | number[], x: number, y: number, style: TextStyle, align: 'left' | 'right' = 'left'): number {
    const bytes = typeof value === 'string' ? encode(value) : value
    const { font, size, color } = style
    this.fonts.add(font)
    const wide = measure(bytes, style)
    const shown = bytes.map((byte, at) => {
      const kern = at ? font.pairs.get(bytes[at - 1] * 256 + byte) : undefined
      return `${kern ? `) ${-kern} (` : ''}${literal(byte)}`
    }).join('')
    this.commands.push(`BT /${font.name} ${size} Tf ${rgb(color)} rg ${at2(align === 'right' ? x - wide : x)} ${at2(this.height - y)} Td [(${shown})] TJ ET`)
    return wide
  }

  box(x: number, y: number, width: number, height: number, color: PdfColor): void {
    this.commands.push(`${rgb(color)} rg ${at2(x)} ${at2(this.height - y - height)} ${at2(width)} ${at2(height)} re f`)
  }

  // An icon's outline, from absolute M, L, C and Z on its 24 by 24 grid.
  icon(paths: readonly string[], x: number, y: number, size: number, color: PdfColor, stroke = 1.6): void {
    const scale = size / 24
    const operators: Record<string, string> = { M: 'm', L: 'l', C: 'c', Z: 'h' }
    const drawn = paths.map((path) => [...path.matchAll(/([MLCZ])([^MLCZ]*)/g)].map(([, command, numbers]) => `${numbers.trim()} ${operators[command]}`).join(' ') + ' S').join(' ')
    this.commands.push(`q ${scale.toFixed(4)} 0 0 ${(-scale).toFixed(4)} ${at2(x)} ${at2(this.height - y)} cm ${rgb(color)} RG ${stroke} w 1 J 1 j ${drawn} Q`)
  }
}

const utf16 = (text: string): string => `<FEFF${[...Array(text.length).keys()].map((at) => text.charCodeAt(at).toString(16).padStart(4, '0')).join('')}>`
const binary = (bytes: Uint8Array): string => {
  let out = ''
  for (let at = 0; at < bytes.length; at += 8192) out += String.fromCharCode(...bytes.subarray(at, at + 8192))
  return out
}

export function pdfFile(title: string, pages: PdfPage[]): Uint8Array<ArrayBuffer> {
  // Built as text where every character is one byte, so offsets are lengths.
  const objects: string[] = ['', '']
  const add = (body: string): string => `${objects.push(body)} 0 R`
  const stream = (body: string, more = ''): string => `<< /Length ${body.length}${more} >>\nstream\n${body}\nendstream`
  const info = add(`<< /Title ${utf16(title)} /Creator (Wealthai) >>`)
  const fonts = [...new Set(pages.flatMap((page) => [...page.fonts]))].map((font) => {
    const file = add(stream(binary(font.file), ` /Length1 ${font.file.length}`))
    const about = add(`<< /Type /FontDescriptor /FontName /${font.name} /Flags ${font.italic ? 96 : 32} /FontBBox [${font.box.join(' ')}] /ItalicAngle ${font.italic} /Ascent ${font.ascent} /Descent ${font.descent} /CapHeight ${font.cap} /StemV 80 /FontFile2 ${file} >>`)
    return `/${font.name} ${add(`<< /Type /Font /Subtype /TrueType /BaseFont /${font.name} /Encoding /WinAnsiEncoding /FirstChar 32 /LastChar 255 /Widths [${font.widths.join(' ')}] /FontDescriptor ${about} >>`)}`
  })
  const kids = pages.map((page) => {
    const content = add(stream(page.commands.join('\n')))
    return add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${page.width} ${page.height}] /Resources << /Font << ${fonts.join(' ')} >> >> /Contents ${content} >>`)
  })
  objects[0] = '<< /Type /Catalog /Pages 2 0 R >>'
  objects[1] = `<< /Type /Pages /Count ${pages.length} /Kids [${kids.join(' ')}] >>`

  let file = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'
  const offsets = objects.map((body, at) => {
    const offset = file.length
    file += `${at + 1} 0 obj\n${body}\nendobj\n`
    return offset
  })
  const start = file.length
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}`
  file += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${info} >>\nstartxref\n${start}\n%%EOF\n`
  return Uint8Array.from(file, (character) => character.charCodeAt(0))
}
