// The object layer of a PDF: a lexer for PDF syntax, every numbered object in
// the file (object streams included) and stream decoding. Enough to read the
// text of a fact sheet; anything it does not understand is skipped. The bytes
// are untrusted: every loop is bounded by the input and inflated data is capped.
import zlib from 'node:zlib'

import { createDecryptor } from './pdf-crypt.js'

const MAX_INFLATED = 16 * 1024 * 1024
// All streams of one document together: a file of many small bombs stops here.
const MAX_DOCUMENT_INFLATED = 64 * 1024 * 1024
const WHITE = new Set([0, 9, 10, 12, 13, 32])
const DELIM = new Set([40, 41, 60, 62, 91, 93, 123, 125, 47, 37])

export class Ref {
  constructor(num, gen) { this.num = num; this.gen = gen }
}
export class Name {
  constructor(name) { this.name = name }
}
export class Op {
  constructor(op) { this.op = op }
}

const isWhite = (byte) => WHITE.has(byte)
const isRegular = (byte) => byte !== undefined && !WHITE.has(byte) && !DELIM.has(byte)

export function createLexer(bytes, start = 0) {
  let pos = start

  function skipSpace() {
    while (pos < bytes.length) {
      const byte = bytes[pos]
      if (isWhite(byte)) pos += 1
      else if (byte === 37) { // % comment
        while (pos < bytes.length && bytes[pos] !== 10 && bytes[pos] !== 13) pos += 1
      } else break
    }
  }

  function literalString() {
    const out = []
    let depth = 1
    pos += 1
    while (pos < bytes.length) {
      const byte = bytes[pos++]
      if (byte === 92) { // backslash
        const next = bytes[pos++]
        const escapes = { 110: 10, 114: 13, 116: 9, 98: 8, 102: 12 }
        if (escapes[next] !== undefined) out.push(escapes[next])
        else if (next >= 48 && next <= 55) {
          let code = next - 48
          for (let i = 0; i < 2 && bytes[pos] >= 48 && bytes[pos] <= 55; i += 1) code = code * 8 + bytes[pos++] - 48
          out.push(code & 255)
        } else if (next === 13) { if (bytes[pos] === 10) pos += 1 } else if (next !== 10 && next !== undefined) out.push(next)
      } else if (byte === 40) { depth += 1; out.push(byte) } else if (byte === 41) {
        depth -= 1
        if (depth === 0) break
        out.push(byte)
      } else out.push(byte)
    }
    return Uint8Array.from(out)
  }

  function hexString() {
    pos += 1
    let digits = ''
    while (pos < bytes.length && bytes[pos] !== 62) {
      const char = String.fromCharCode(bytes[pos++])
      if (/[0-9a-fA-F]/.test(char)) digits += char
    }
    pos += 1
    if (digits.length % 2) digits += '0'
    return Uint8Array.from(digits.match(/../g) ?? [], (pair) => parseInt(pair, 16))
  }

  function word() {
    const begin = pos
    while (isRegular(bytes[pos])) pos += 1
    return Buffer.from(bytes.subarray(begin, pos)).toString('latin1')
  }

  // One token: a number, string (Uint8Array), Name, Op, or a bracket marker.
  function token() {
    skipSpace()
    if (pos >= bytes.length) return undefined
    const byte = bytes[pos]
    if (byte === 40) return literalString()
    if (byte === 60) {
      if (bytes[pos + 1] === 60) { pos += 2; return '<<' }
      return hexString()
    }
    if (byte === 62 && bytes[pos + 1] === 62) { pos += 2; return '>>' }
    if (byte === 91 || byte === 93 || byte === 123 || byte === 125) { pos += 1; return String.fromCharCode(byte) }
    if (byte === 47) {
      pos += 1
      return new Name(word().replace(/#([0-9a-fA-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16))))
    }
    if (DELIM.has(byte)) { pos += 1; return new Op(String.fromCharCode(byte)) }
    const text = word()
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(text)) return Number(text)
    return new Op(text)
  }

  // A whole object: dictionaries and arrays are built, "n g R" becomes a Ref.
  function object(depth = 0) {
    const first = token()
    if (depth > 64) return null
    if (first === '<<') {
      const dict = new Map()
      for (;;) {
        const key = object(depth + 1)
        if (key === '>>' || key === undefined) return dict
        if (key instanceof Name) dict.set(key.name, object(depth + 1))
      }
    }
    if (first === '[') {
      const list = []
      for (;;) {
        const item = object(depth + 1)
        if (item === ']' || item === undefined) return list
        list.push(item)
      }
    }
    if (typeof first === 'number' && Number.isInteger(first)) {
      const save = pos
      const gen = token()
      if (typeof gen === 'number' && Number.isInteger(gen)) {
        const r = token()
        if (r instanceof Op && r.op === 'R') return new Ref(first, gen)
      }
      pos = save
    }
    if (first instanceof Op) {
      if (first.op === 'true') return true
      if (first.op === 'false') return false
      if (first.op === 'null') return null
    }
    return first
  }

  return {
    token, object, skipSpace,
    get pos() { return pos },
    set pos(value) { pos = value }
  }
}

function inflate(data) {
  const options = { maxOutputLength: MAX_INFLATED, finishFlush: zlib.constants.Z_SYNC_FLUSH }
  try {
    return zlib.inflateSync(data, options)
  } catch {
    try {
      return zlib.inflateRawSync(data.subarray(2), options)
    } catch {
      return null
    }
  }
}

function ascii85(data) {
  const text = Buffer.from(data).toString('latin1').replace(/\s+/g, '').replace(/~>.*$/, '')
  const out = []
  let group = []
  const flush = (count) => {
    let value = 0
    for (let i = 0; i < 5; i += 1) value = value * 85 + (group[i] ?? 84)
    for (let i = 0; i < count - 1; i += 1) out.push((value >>> (24 - 8 * i)) & 255)
  }
  for (const char of text) {
    if (char === 'z' && group.length === 0) { out.push(0, 0, 0, 0); continue }
    group.push(char.charCodeAt(0) - 33)
    if (group.length === 5) { flush(5); group = [] }
  }
  if (group.length) flush(group.length)
  return Buffer.from(out)
}

// PNG predictors, as used by cross-reference and object streams.
function unpredict(data, params) {
  const predictor = params?.get?.('Predictor') ?? 1
  if (predictor < 10) return data
  const columns = params.get('Columns') ?? 1
  const row = columns + 1
  const out = Buffer.alloc(Math.floor(data.length / row) * columns)
  for (let r = 0; r * row < data.length - columns; r += 1) {
    const type = data[r * row]
    for (let c = 0; c < columns; c += 1) {
      const raw = data[r * row + 1 + c]
      const up = r > 0 ? out[(r - 1) * columns + c] : 0
      const left = c > 0 ? out[r * columns + c - 1] : 0
      out[r * columns + c] = type === 2 ? raw + up : type === 1 ? raw + left : type === 3 ? raw + ((left + up) >> 1) : raw
    }
  }
  return out
}

// maxInflated: all streams of the document together, decoded.
const bytesOf = (value) => (value instanceof Uint8Array ? Buffer.from(value) : null)

export function createDocument(bytes, { maxInflated = MAX_DOCUMENT_INFLATED } = {}) {
  const objects = new Map()
  let budget = maxInflated
  let decrypt = null
  const lexer = createLexer(bytes)

  function readStream(dict, at, num, gen) {
    let start = at
    if (bytes[start] === 13) start += 1
    if (bytes[start] === 10) start += 1
    let length = dict.get('Length')
    if (length instanceof Ref) length = undefined // resolved later, if needed
    let end = Number.isInteger(length) && start + length <= bytes.length ? start + length : -1
    if (end < 0 || Buffer.from(bytes.subarray(end, end + 30)).toString('latin1').indexOf('endstream') < 0) {
      end = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length).indexOf('endstream', start, 'latin1')
      if (end < 0) end = bytes.length
    }
    return { dict, raw: bytes.subarray(start, end), num, gen }
  }

  // Every "n g obj" in the file, last definition wins (incremental updates).
  const text = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length).toString('latin1')
  const header = /(\d+)\s+(\d+)\s+obj\b/g
  for (let match = header.exec(text); match; match = header.exec(text)) {
    lexer.pos = match.index + match[0].length
    const value = lexer.object()
    lexer.skipSpace()
    const after = lexer.pos
    if (value instanceof Map && text.startsWith('stream', after)) {
      const stream = readStream(value, after + 6, Number(match[1]), Number(match[2]))
      objects.set(Number(match[1]), stream)
      header.lastIndex = stream.raw.byteOffset - bytes.byteOffset + stream.raw.length
    } else {
      objects.set(Number(match[1]), value)
      header.lastIndex = Math.max(after, header.lastIndex)
    }
  }

  const resolve = (value, depth = 0) => (value instanceof Ref && depth < 32 ? resolve(objects.get(value.num), depth + 1) : value)

  function decode(stream) {
    if (!stream?.raw) return null
    if (stream.decoded !== undefined) return stream.decoded
    if (budget <= 0) return null
    const filters = [resolve(stream.dict.get('Filter'))].flat().filter(Boolean).map((filter) => resolve(filter)?.name)
    const params = [resolve(stream.dict.get('DecodeParms'))].flat().map((entry) => resolve(entry))
    let data = Buffer.from(stream.raw)
    // Cross-reference streams are never encrypted; objects in an object
    // stream were decrypted with it.
    if (decrypt && stream.num !== undefined && resolve(stream.dict.get('Type'))?.name !== 'XRef') {
      data = decrypt(data, stream.num, stream.gen)
      if (!data) return (stream.decoded = null)
    }
    for (const [index, filter] of filters.entries()) {
      if (filter === 'FlateDecode' || filter === 'Fl') data = inflate(data)
      else if (filter === 'ASCII85Decode' || filter === 'A85') data = ascii85(data)
      else if (filter === 'ASCIIHexDecode' || filter === 'AHx') data = Buffer.from(createLexer(Buffer.from(`<${data.toString('latin1')}`)).token())
      else data = null // images and other filters carry no text
      if (!data) break
      data = unpredict(data, params[index])
    }
    if (data) {
      budget -= data.length
      if (budget < 0) data = null
    }
    stream.decoded = data
    return data
  }

  function trailer() {
    const at = text.lastIndexOf('trailer')
    if (at >= 0) {
      lexer.pos = at + 7
      const dict = lexer.object()
      if (dict instanceof Map && dict.get('Root')) return dict
    }
    for (const value of objects.values()) {
      if (value?.dict instanceof Map && resolve(value.dict.get('Type'))?.name === 'XRef' && value.dict.get('Root')) return value.dict
    }
    for (const [num, value] of objects) {
      if (value instanceof Map && resolve(value.get('Type'))?.name === 'Catalog') return new Map([['Root', new Ref(num, 0)]])
    }
    return new Map()
  }

  // The trailer first: object streams may need decrypting before they are read.
  let info = trailer()
  let encrypted = info.has('Encrypt')
  if (encrypted) {
    decrypt = createDecryptor(resolve(info.get('Encrypt')), bytesOf(resolve(info.get('ID'))?.[0]))
    encrypted = !decrypt
  }
  // Objects packed inside object streams (PDF 1.5+).
  for (const value of [...objects.values()]) {
    if (!(value?.dict instanceof Map) || resolve(value.dict.get('Type'))?.name !== 'ObjStm') continue
    const data = decode(value)
    if (!data) continue
    const count = resolve(value.dict.get('N')) ?? 0
    const first = resolve(value.dict.get('First')) ?? 0
    const inner = createLexer(data)
    const entries = []
    for (let i = 0; i < count && i < 100000; i += 1) entries.push([inner.token(), inner.token()])
    for (const [num, offset] of entries) {
      if (typeof num !== 'number' || typeof offset !== 'number' || objects.has(num)) continue
      inner.pos = first + offset
      objects.set(num, inner.object())
    }
  }
  if (!info.get('Root')) info = trailer()
  return { objects, resolve, decode, root: resolve(info.get('Root')), encrypted }
}
