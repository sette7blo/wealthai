// Turns a CSV file into transactions for one account, line by line, without
// saving anything. A line already imported (same content) is a duplicate and
// is skipped. instruction.md 8.
import crypto from 'node:crypto'

import { id as idField } from '../shared/fields.js'
import { httpError } from '../shared/http.js'
import { parseDate, parseNumber, readCsv, typeFor } from './csv.js'
import { replay } from './ledger.js'
import { cleanTransaction } from './validation.js'

const MAX_BYTES = 2 * 1024 * 1024
const MAX_ROWS = 5000

function rowRef(t) {
  const key = [t.date, t.type, t.assetId ?? '', t.quantity, t.price, t.amount, t.fee, t.currency].join('|')
  return crypto.createHash('sha256').update(key).digest('hex').slice(0, 32)
}

function lineInput(fields, accountId, separator, findAssetsBySymbol) {
  const type = typeFor(fields.type)
  if (!type) throw new Error(fields.type ? `Unknown type "${fields.type}"` : 'No type')
  const date = parseDate(fields.date)
  if (!date) throw new Error(fields.date ? `Unreadable date "${fields.date}"` : 'No date')
  let assetId = null
  if (fields.symbol) {
    const found = findAssetsBySymbol(fields.symbol)
    if (!found.length) throw new Error(`Unknown asset "${fields.symbol}": add it under Assets first`)
    if (found.length > 1) throw new Error(`"${fields.symbol}" matches ${found.length} assets; use the source symbol`)
    assetId = found[0].id
  }
  const number = (name) => {
    const value = parseNumber(fields[name], separator)
    if (Number.isNaN(value)) throw new Error(`Unreadable ${name} "${fields[name]}"`)
    return value ?? undefined
  }
  const quantity = number('quantity')
  const price = number('price')
  let total = number('amount')
  // A trade given as units and total has its price worked out.
  const tradePrice = price ?? (quantity && total !== undefined ? total / quantity : undefined)
  if (type === 'buy' || type === 'sell' || type === 'transfer_in' || type === 'transfer_out' || type === 'reward' || type === 'split') total = undefined
  return { accountId, assetId, type, date, quantity, price: tradePrice, amount: total, fee: number('fee'), currency: fields.currency || undefined, note: fields.note || undefined }
}

export function previewImport(input, ctx) {
  const accountId = idField(input.accountId, 'accountId')
  if (!ctx.account(accountId)) throw httpError('accountId does not name an account', 400)
  if (typeof input.csv !== 'string' || !input.csv.trim()) throw httpError('csv must be the text of a CSV file', 400)
  if (Buffer.byteLength(input.csv) > MAX_BYTES) throw httpError('The file is larger than 2 MB', 413)
  const { separator, columns, unknown, records } = readCsv(input.csv)
  if (!columns.includes('date') || !columns.includes('type')) throw httpError('The file needs a header row with at least date and type columns', 400)
  if (records.length > MAX_ROWS) throw httpError(`The file has more than ${MAX_ROWS} lines`, 413)

  const rows = records.map(({ line, fields }) => {
    try {
      const transaction = cleanTransaction(lineInput(fields, accountId, separator, ctx.findAssetsBySymbol), ctx)
      const ref = rowRef(transaction)
      return { line, transaction, ref, duplicate: ctx.hasImportRef(accountId, ref), error: null }
    } catch (error) {
      return { line, transaction: null, ref: null, duplicate: false, error: error.message }
    }
  })

  // The same line twice in one file is imported once.
  const seen = new Set()
  for (const row of rows) {
    if (!row.ref) continue
    if (seen.has(row.ref)) row.duplicate = true
    seen.add(row.ref)
  }

  // Each position must add up with what the account already has.
  const byAsset = new Map()
  for (const row of rows) {
    if (row.transaction?.assetId && !row.duplicate) {
      if (!byAsset.has(row.transaction.assetId)) byAsset.set(row.transaction.assetId, [])
      byAsset.get(row.transaction.assetId).push(row)
    }
  }
  const method = ctx.account(accountId).cost_method
  for (const [assetId, assetRows] of byAsset) {
    const combined = [...ctx.listPosition(accountId, assetId), ...assetRows.map((row, index) => ({ ...row.transaction, id: 1e12 + index, row }))]
      .sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id)
    const { oversold } = replay(combined, { method })
    if (oversold) {
      const culprit = combined.find((t) => t.id === oversold.id)?.row
      if (culprit) culprit.error = `Sells more than the account held on ${oversold.date}`
      else assetRows[0].error = `With this file, the account would hold less than nothing on ${oversold.date}`
    }
  }

  const errors = rows.filter((row) => row.error).length
  return {
    columns: columns.filter(Boolean),
    ignoredColumns: unknown,
    rows: rows.map(({ line, transaction, ref, duplicate, error }) => ({ line, transaction: error ? null : transaction, ref, duplicate, error })),
    errors,
    duplicates: rows.filter((row) => row.duplicate && !row.error).length,
    ready: rows.filter((row) => !row.error && !row.duplicate).length
  }
}
