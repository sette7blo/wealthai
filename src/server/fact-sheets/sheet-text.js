// The cells of a spreadsheet's first sheet as text, one row a line: an .xlsx
// is a zip of XML, read here with node:zlib and nothing else. Only the shared
// strings and the first worksheet are opened; no formula, macro or link is
// followed, and every part is capped in size.
import zlib from 'node:zlib'

import { httpError } from '../shared/http.js'

const MAX_PART_BYTES = 20 * 1024 * 1024
const MAX_ROWS = 2000
const XML_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

export const isZip = (bytes) => bytes.length > 22 && bytes.readUInt32LE(0) === 0x04034b50

const unreadable = () => httpError('The spreadsheet could not be read', 422)

// name -> { method, offset, size } from the zip's central directory.
function zipEntries(bytes) {
  let end = -1
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--) {
    if (bytes.readUInt32LE(i) === 0x06054b50) { end = i; break }
  }
  if (end < 0) throw unreadable()
  const count = bytes.readUInt16LE(end + 10)
  let at = bytes.readUInt32LE(end + 16)
  const entries = new Map()
  for (let n = 0; n < count; n++) {
    if (at + 46 > bytes.length || bytes.readUInt32LE(at) !== 0x02014b50) throw unreadable()
    const method = bytes.readUInt16LE(at + 10)
    const size = bytes.readUInt32LE(at + 20)
    const nameLength = bytes.readUInt16LE(at + 28)
    const extra = bytes.readUInt16LE(at + 30) + bytes.readUInt16LE(at + 32)
    const offset = bytes.readUInt32LE(at + 42)
    entries.set(bytes.subarray(at + 46, at + 46 + nameLength).toString('utf8'), { method, offset, size })
    at += 46 + nameLength + extra
  }
  return entries
}

function readEntry(bytes, entry) {
  const at = entry.offset
  if (at + 30 > bytes.length || bytes.readUInt32LE(at) !== 0x04034b50) throw unreadable()
  const start = at + 30 + bytes.readUInt16LE(at + 26) + bytes.readUInt16LE(at + 28)
  const data = bytes.subarray(start, start + entry.size)
  try {
    if (entry.method === 0) return data.toString('utf8')
    if (entry.method === 8) return zlib.inflateRawSync(data, { maxOutputLength: MAX_PART_BYTES }).toString('utf8')
  } catch {
    throw unreadable()
  }
  throw unreadable()
}

const xmlText = (value) => value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name) => {
  if (name[0] === '#') {
    const code = name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1))
    return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : ' '
  }
  return XML_ENTITIES[name.toLowerCase()] ?? whole
})

// The text runs of a shared string or an inline string, joined.
const runs = (xml) => xmlText([...xml.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((match) => match[1]).join(''))

// A serial day count (1900 system) as an ISO date.
const excelDate = (serial) => new Date(Date.UTC(1899, 11, 30) + Math.round(serial) * 86_400_000).toISOString().slice(0, 10)

export function sheetText(bytes) {
  const entries = zipEntries(bytes)
  const sheetName = [...entries.keys()].filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/.test(name))
    .sort((a, b) => Number(/(\d+)\.xml$/.exec(a)[1]) - Number(/(\d+)\.xml$/.exec(b)[1]))[0]
  if (!sheetName) throw httpError('That is not a spreadsheet with a sheet to read', 415)
  const shared = entries.has('xl/sharedStrings.xml')
    ? [...readEntry(bytes, entries.get('xl/sharedStrings.xml')).matchAll(/<si>([\s\S]*?)<\/si>/g)].map((match) => runs(match[1]))
    : []
  const rows = []
  for (const row of readEntry(bytes, entries.get(sheetName)).matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    if (rows.length >= MAX_ROWS) break
    const cells = []
    for (const [, attributes, body = ''] of row[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const type = /\bt="([^"]+)"/.exec(attributes)?.[1] ?? 'n'
      const value = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? ''
      if (type === 's') cells.push(shared[Number(value)] ?? '')
      else if (type === 'inlineStr') cells.push(runs(body))
      else cells.push(xmlText(value))
    }
    rows.push(cells)
  }
  // A column headed as a date holds day counts: written as dates.
  const header = rows[0] ?? []
  const dateColumns = header.map((name, i) => (/date|as.?of/i.test(name) ? i : -1)).filter((i) => i >= 0)
  for (const cells of rows.slice(1)) {
    for (const i of dateColumns) {
      const serial = Number(cells[i])
      if (cells[i] !== '' && Number.isFinite(serial) && serial > 20000 && serial < 80000) cells[i] = excelDate(serial)
    }
  }
  return rows.map((cells) => cells.map((cell) => cell.trim()).join(' | ')).join('\n')
}
