// Reads a CSV export into rows of named fields. Pure. Handles quoted fields,
// a comma or semicolon separator, and decimal commas when the separator is a
// semicolon. instruction.md 8.

const ALIASES = {
  date: ['date', 'trade date', 'datetime', 'time'],
  type: ['type', 'action', 'side', 'transaction type'],
  symbol: ['symbol', 'ticker', 'isin', 'asset', 'coin'],
  quantity: ['quantity', 'shares', 'units', 'qty', 'amount of shares'],
  price: ['price', 'unit price', 'price per share'],
  amount: ['amount', 'total', 'value', 'cash'],
  fee: ['fee', 'fees', 'commission', 'tax', 'withheld'],
  currency: ['currency', 'ccy'],
  note: ['note', 'notes', 'comment', 'description']
}

const TYPE_ALIASES = {
  buy: ['buy', 'bought', 'purchase', 'market buy', 'limit buy'],
  sell: ['sell', 'sold', 'sale', 'market sell', 'limit sell'],
  dividend: ['dividend', 'dividends', 'div', 'distribution'],
  interest: ['interest'],
  fee: ['fee', 'fees', 'custody fee'],
  deposit: ['deposit', 'cash in', 'top up', 'top-up'],
  withdrawal: ['withdrawal', 'withdraw', 'cash out'],
  transfer_in: ['transfer in', 'transfer_in', 'receive', 'received'],
  transfer_out: ['transfer out', 'transfer_out', 'send', 'sent'],
  split: ['split', 'stock split'],
  reward: ['reward', 'staking', 'staking reward', 'airdrop']
}

function splitLines(text) {
  const rows = []
  let field = ''
  let row = []
  let quoted = false
  const separator = detectSeparator(text)
  for (let index = 0; index < text.length; index++) {
    const char = text[index]
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') { field += '"'; index++ }
      else if (char === '"') quoted = false
      else field += char
    } else if (char === '"') quoted = true
    else if (char === separator) { row.push(field); field = '' }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[index + 1] === '\n') index++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else field += char
  }
  if (field || row.length) { row.push(field); rows.push(row) }
  return { rows: rows.filter((cells) => cells.some((cell) => cell.trim())), separator }
}

function detectSeparator(text) {
  const header = text.split(/\r?\n/, 1)[0] ?? ''
  return (header.match(/;/g)?.length ?? 0) > (header.match(/,/g)?.length ?? 0) ? ';' : ','
}

export function fieldFor(header) {
  const name = header.trim().toLowerCase()
  return Object.entries(ALIASES).find(([, names]) => names.includes(name))?.[0] ?? null
}

export function typeFor(value) {
  const name = String(value ?? '').trim().toLowerCase()
  return Object.entries(TYPE_ALIASES).find(([, names]) => names.includes(name))?.[0] ?? null
}

// "1 234,5" with a semicolon file, "1,234.5" with a comma file.
export function parseNumber(value, separator) {
  const raw = String(value ?? '').trim().replace(/\s|'/g, '')
  if (!raw) return null
  const clean = separator === ';' ? raw.replace(/\./g, '').replace(',', '.') : raw.replace(/,/g, '')
  const digits = clean.replace(/^[^\d.]+|[^\d.]+$/g, '')
  const number = /\d/.test(digits) ? Number(digits) : Number.NaN
  return Number.isFinite(number) ? Math.abs(number) : Number.NaN
}

// Dates as 2024-03-15, 2024-03-15T10:00, 15/03/2024 or 15.03.2024 (day first).
export function parseDate(value) {
  const raw = String(value ?? '').trim()
  let match = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw)
  if (match) return `${match[1]}-${match[2]}-${match[3]}`
  match = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})/.exec(raw)
  if (match) return `${match[3]}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}`
  return null
}

// -> { columns: ['date', ...] per position, records: [{ line, fields }] }
export function readCsv(text) {
  const { rows, separator } = splitLines(String(text ?? '').replace(/^﻿/, ''))
  if (!rows.length) return { separator, columns: [], unknown: [], records: [] }
  const headers = rows[0]
  const columns = headers.map(fieldFor)
  const records = rows.slice(1).map((cells, index) => {
    const fields = {}
    columns.forEach((column, position) => {
      if (column && fields[column] === undefined) fields[column] = (cells[position] ?? '').trim()
    })
    return { line: index + 2, fields }
  })
  return { separator, columns, unknown: headers.filter((_, position) => !columns[position]).map((header) => header.trim()).filter(Boolean), records }
}
