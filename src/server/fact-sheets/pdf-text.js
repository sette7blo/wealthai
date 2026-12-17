// The text of a PDF, page by page, in drawing order, one line per text line.
// Reads fonts' ToUnicode maps and simple encodings; draws nothing. Good enough
// for a fact sheet's tables to reach a reader as "Financials 13.2%".
import { createDocument, createLexer, Name, Op } from './pdf-objects.js'

const MAX_PAGES = 40
const MAX_TEXT = 200000

// Windows-1252's printable codes outside Latin-1.
const WIN_ANSI = { 128: 0x20ac, 130: 0x201a, 131: 0x192, 132: 0x201e, 133: 0x2026, 134: 0x2020, 135: 0x2021, 136: 0x2c6, 137: 0x2030, 138: 0x160, 139: 0x2039, 140: 0x152, 142: 0x17d, 145: 0x2018, 146: 0x2019, 147: 0x201c, 148: 0x201d, 149: 0x2022, 150: 0x2013, 151: 0x2014, 152: 0x2dc, 153: 0x2122, 154: 0x161, 155: 0x203a, 156: 0x153, 158: 0x17e, 159: 0x178 }

const GLYPHS = {
  space: ' ', exclam: '!', quotedbl: '"', numbersign: '#', dollar: '$', percent: '%', ampersand: '&', quotesingle: "'", quoteright: '’', quoteleft: '‘',
  parenleft: '(', parenright: ')', asterisk: '*', plus: '+', comma: ',', hyphen: '-', minus: '-', period: '.', slash: '/', colon: ':', semicolon: ';',
  less: '<', equal: '=', greater: '>', question: '?', at: '@', bracketleft: '[', backslash: '\\', bracketright: ']', underscore: '_', bar: '|',
  zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9',
  endash: '–', emdash: '—', quotedblleft: '“', quotedblright: '”', bullet: '•', ellipsis: '…', degree: '°',
  registered: '®', copyright: '©', trademark: '™', fi: 'fi', fl: 'fl', ff: 'ff', ffi: 'ffi', ffl: 'ffl', nbspace: ' ', sterling: '£', Euro: '€',
  eacute: 'é', egrave: 'è', ecircumflex: 'ê', agrave: 'à', acircumflex: 'â', ccedilla: 'ç', ocircumflex: 'ô', ucircumflex: 'û', icircumflex: 'î', Eacute: 'É'
}

function glyphText(name) {
  if (GLYPHS[name] !== undefined) return GLYPHS[name]
  if (/^[A-Za-z]$/.test(name)) return name
  const uni = /^uni([0-9A-F]{4})/i.exec(name) ?? /^u([0-9A-F]{4,6})$/i.exec(name)
  if (uni) return String.fromCodePoint(parseInt(uni[1], 16))
  const base = name.split(/[._]/)[0]
  return base !== name ? glyphText(base) : ''
}

const utf16 = (bytes) => {
  let out = ''
  for (let i = 0; i + 1 < bytes.length; i += 2) out += String.fromCharCode((bytes[i] << 8) | bytes[i + 1])
  return out
}
const codeOf = (bytes) => bytes.reduce((code, byte) => code * 256 + byte, 0)

// A ToUnicode CMap: code -> text, and how many bytes each code takes.
function parseCMap(data) {
  const map = new Map()
  const widths = new Set()
  const lexer = createLexer(data)
  const tokens = []
  for (let token = lexer.token(); token !== undefined && tokens.length < 400000; token = lexer.token()) tokens.push(token)
  for (let i = 0; i < tokens.length; i += 1) {
    const op = tokens[i] instanceof Op ? tokens[i].op : null
    if (op === 'begincodespacerange') {
      for (i += 1; i + 1 < tokens.length && tokens[i] instanceof Uint8Array; i += 2) widths.add(tokens[i].length)
    } else if (op === 'beginbfchar') {
      for (i += 1; i + 1 < tokens.length && tokens[i] instanceof Uint8Array; i += 2) {
        if (tokens[i + 1] instanceof Uint8Array) map.set(codeOf(tokens[i]), utf16(tokens[i + 1]))
      }
    } else if (op === 'beginbfrange') {
      for (i += 1; i + 2 < tokens.length && tokens[i] instanceof Uint8Array; ) {
        const lo = codeOf(tokens[i])
        const hi = Math.min(codeOf(tokens[i + 1]), lo + 65535)
        if (tokens[i + 2] === '[') {
          let j = i + 3
          for (let code = lo; tokens[j] instanceof Uint8Array; code += 1, j += 1) map.set(code, utf16(tokens[j]))
          i = j + 1
        } else {
          const dst = tokens[i + 2]
          if (dst instanceof Uint8Array && dst.length >= 2) {
            const start = (dst[dst.length - 2] << 8) | dst[dst.length - 1]
            const prefix = utf16(dst.subarray(0, dst.length - 2))
            for (let code = lo; code <= hi; code += 1) map.set(code, prefix + String.fromCharCode(start + code - lo))
          }
          i += 3
        }
      }
    }
  }
  return { map, bytes: widths.size ? Math.min(...widths) : 2 }
}

function createFont(doc, font) {
  const { resolve, decode } = doc
  const subtype = resolve(font?.get?.('Subtype'))?.name
  const toUnicode = resolve(font?.get?.('ToUnicode'))
  const cmap = toUnicode?.raw ? decode(toUnicode) : null
  const parsed = cmap ? parseCMap(cmap) : null
  const composite = subtype === 'Type0'
  const differences = new Map()
  const encoding = resolve(font?.get?.('Encoding'))
  const list = encoding instanceof Map ? resolve(encoding.get('Differences')) : null
  if (Array.isArray(list)) {
    let code = 0
    for (const entry of list) {
      if (typeof entry === 'number') code = entry
      else if (entry instanceof Name) differences.set(code++, glyphText(entry.name))
    }
  }
  const width = composite ? (parsed?.bytes ?? 2) : 1
  return (bytes) => {
    let out = ''
    for (let i = 0; i + width <= bytes.length; i += width) {
      const code = codeOf(bytes.subarray(i, i + width))
      if (parsed?.map.has(code)) out += parsed.map.get(code)
      else if (composite) continue // a glyph id without a map says nothing
      else if (differences.has(code)) out += differences.get(code)
      else if (code >= 32) out += String.fromCharCode(WIN_ANSI[code] ?? code)
    }
    return out
  }
}

function contentText(doc, data, resources, fonts, depth, out) {
  const { resolve } = doc
  const fontDict = resolve(resources?.get?.('Font'))
  const xobjects = resolve(resources?.get?.('XObject'))
  const fontFor = (name) => {
    const ref = fontDict?.get?.(name)
    const key = ref?.num ?? name
    if (!fonts.has(key)) fonts.set(key, createFont(doc, resolve(ref)))
    return fonts.get(key)
  }
  const lexer = createLexer(data)
  const stack = []
  let operands = []
  let font = null
  // Where text lands on the page: the text line matrix within the graphics
  // matrix (cm). Issuers' tools place text with either, or both.
  let ctm = [1, 0, 0, 1, 0, 0]
  let line = [1, 0, 0, 1, 0, 0]
  let leading = 0
  let moved = true
  let lineY = null
  // T* and ' always start a line, even with no leading set.
  let broken = false
  const multiply = (m, n) => [
    m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3],
    m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3],
    m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]
  ]
  const moveLine = (tx, ty) => { line = multiply([1, 0, 0, 1, tx, ty], line); moved = true }
  // A show after a move to another height starts a line; a move along the
  // same line leaves a gap.
  const place = () => {
    if (!moved) return
    moved = false
    const y = multiply(line, ctm)[5]
    const last = out[out.length - 1]
    if (broken || lineY === null || Math.abs(y - lineY) > 1) { if (last && !last.endsWith('\n')) out.push('\n') } else if (last && !/\s$/.test(last)) out.push(' ')
    lineY = y
    broken = false
  }
  const show = (bytes) => {
    if (!font || !(bytes instanceof Uint8Array)) return
    place()
    out.push(font(bytes))
  }
  const numbers = (list, count) => list.length === count && list.every((value) => typeof value === 'number')
  for (let token = lexer.token(); token !== undefined; token = lexer.token()) {
    if (!(token instanceof Op)) {
      if (token === '[') {
        lexer.pos -= 1
        operands.push(lexer.object())
      } else if (token === '<<') {
        lexer.pos -= 2
        operands.push(lexer.object())
      } else operands.push(token)
      continue
    }
    const op = token.op
    const n = operands
    operands = []
    if (op === 'BI') { // inline image: skip its bytes to EI
      const text = Buffer.from(data.buffer, data.byteOffset, data.length)
      const end = text.indexOf('EI', text.indexOf('ID', lexer.pos, 'latin1'), 'latin1')
      lexer.pos = end < 0 ? data.length : end + 2
    } else if (op === 'q') { if (stack.length < 64) stack.push({ font, ctm }) } else if (op === 'Q') {
      const saved = stack.pop()
      if (saved) ({ font, ctm } = saved)
      moved = true
    } else if (op === 'cm' && numbers(n, 6)) { ctm = multiply(n, ctm); moved = true } else if (op === 'Tf' && n[0] instanceof Name) font = fontFor(n[0].name)
    else if (op === 'TL' && numbers(n, 1)) leading = n[0]
    else if (op === 'BT') { line = [1, 0, 0, 1, 0, 0]; moved = true } else if (op === 'Tm' && numbers(n, 6)) { line = n; moved = true } else if (op === 'Td' && numbers(n, 2)) moveLine(n[0], n[1])
    else if (op === 'TD' && numbers(n, 2)) { leading = -n[1]; moveLine(n[0], n[1]) } else if (op === 'T*') { moveLine(0, -leading); broken = true }
    else if (op === 'Tj') show(n[0])
    else if (op === "'" || op === '"') { moveLine(0, -leading); broken = true; show(n[n.length - 1]) } else if (op === 'TJ' && Array.isArray(n[0])) {
      for (const part of n[0]) {
        if (typeof part === 'number' && part < -250) out.push(' ')
        else show(part)
      }
    } else if (op === 'Do' && n[0] instanceof Name && depth < 4) {
      const form = resolve(xobjects?.get?.(n[0].name))
      if (form?.dict && resolve(form.dict.get('Subtype'))?.name === 'Form') {
        const inner = doc.decode(form)
        if (inner) contentText(doc, inner, resolve(form.dict.get('Resources')) ?? resources, new Map(), depth + 1, out)
        out.push('\n')
        lineY = null
        moved = true
      }
    }
  }
}

function pages(doc, maxPages) {
  const found = []
  const seen = new Set()
  const walk = (node, inherited, depth) => {
    if (!(node instanceof Map) || depth > 32 || found.length >= maxPages || seen.has(node)) return
    seen.add(node)
    const resources = doc.resolve(node.get('Resources')) ?? inherited
    const kids = doc.resolve(node.get('Kids'))
    if (Array.isArray(kids)) for (const kid of kids) walk(doc.resolve(kid), resources, depth + 1)
    else found.push({ node, resources })
  }
  walk(doc.resolve(doc.root?.get?.('Pages')), null, 0)
  return found
}

// Each page's text, up to maxPages pages and maxText characters in all;
// maxInflated caps the document's decoded streams together.
export function pdfPages(bytes, { maxPages = MAX_PAGES, maxText = MAX_TEXT, maxInflated } = {}) {
  const doc = createDocument(bytes, { maxInflated })
  if (doc.encrypted) throw Object.assign(new Error('The PDF is encrypted'), { statusCode: 422 })
  const fonts = new Map()
  const pageTexts = []
  let length = 0
  for (const { node, resources } of pages(doc, maxPages)) {
    const contents = [doc.resolve(node.get('Contents'))].flat().map((part) => doc.resolve(part))
    const out = []
    for (const part of contents) {
      const data = doc.decode(part)
      if (data) contentText(doc, data, resources, fonts, 0, out)
      out.push('\n')
    }
    const text = out.join('')
      .replace(/[^\S\n]+/g, ' ')
      .replace(/ *\n */g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
    pageTexts.push(text)
    length += text.length
    if (length > maxText) break
  }
  return pageTexts
}

// The PDF's text, or '' when it has none that can be read.
export function pdfText(bytes) {
  return pdfPages(bytes).join('\n\n').slice(0, MAX_TEXT)
}
