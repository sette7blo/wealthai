// Transactions: the only source of truth for holdings. Every change is
// checked by replaying the positions it touches, so a sale never takes more
// units than the account held on that day. instruction.md 7.
import { createTransactionRepository } from '../db/repositories/transactions.js'
import { inTransaction } from '../db/transaction.js'
import { httpError } from '../shared/http.js'
import { replay } from './ledger.js'
import { cleanTransaction, toTransaction, TRADES } from './validation.js'
import { previewImport } from './import.js'

export function createTransactionService(db, { getAccountRow, getAssetRow, findAssetsBySymbol, today, getDecision = () => null, inTotals = () => true, onChanged = () => {} }) {
  const repository = createTransactionRepository(db)
  const ctx = () => ({ account: getAccountRow, asset: getAssetRow, decision: getDecision, today: today() })

  function list({ accountId = null, assetId = null, type = null } = {}) {
    // Without an account: the accounts counted in the whole portfolio.
    const rows = repository.list({ accountId, assetId }).filter((row) => accountId !== null || inTotals(Number(row.account_id)))
    return rows.filter((row) => !type || row.type === type).reverse().map(toTransaction)
  }

  function get(id) {
    const row = repository.get(id)
    if (!row) throw httpError('Transaction not found', 404)
    return toTransaction(row)
  }

  // Replays one account's position in one asset with a change applied.
  function checkPosition(accountId, assetId, change) {
    if (assetId === null) return
    const account = getAccountRow(accountId)
    let rows = repository.list({ accountId, assetId })
    if (change.removeId) rows = rows.filter((row) => row.id !== change.removeId)
    if (change.add) rows = [...rows, { ...change.add, id: change.add.id ?? Number.MAX_SAFE_INTEGER }]
    rows.sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id)
    const { oversold } = replay(rows, { method: account.cost_method })
    if (oversold) {
      const asset = getAssetRow(assetId)
      throw httpError(`On ${oversold.date} this would take more ${asset.symbol} than ${account.name} held (${Number(oversold.held.toFixed(8))}).`, 400)
    }
  }

  function create(input = {}) {
    const clean = cleanTransaction(input, ctx())
    checkPosition(clean.accountId, clean.assetId, { add: clean })
    const saved = toTransaction(repository.insert(clean))
    onChanged([clean.assetId])
    return saved
  }

  function update(id, input = {}) {
    const current = get(id)
    // A trade is always in its asset's currency, so a new asset brings its own.
    const { currency, ...kept } = current
    const carried = TRADES.includes(input.type ?? current.type) ? kept : current
    const next = { ...carried, ...input }
    // Another asset or type no longer comes from that decision.
    if (input.decisionId === undefined && (next.type !== current.type || Number(next.assetId) !== current.assetId)) next.decisionId = null
    const clean = cleanTransaction(next, ctx())
    // Both the old place and the new one must still add up.
    checkPosition(current.accountId, current.assetId, { removeId: id })
    checkPosition(clean.accountId, clean.assetId, { removeId: id, add: { ...clean, id } })
    const saved = toTransaction(repository.update(id, clean))
    onChanged([clean.assetId])
    return saved
  }

  // The owner says a price far from the market's is right; changing the
  // trade's date, price, type or asset asks again.
  function confirmPrice(id) {
    get(id)
    repository.confirmPrice(id)
  }

  function remove(id) {
    const current = get(id)
    checkPosition(current.accountId, current.assetId, { removeId: id })
    repository.remove(id)
  }

  function importPreview(input = {}) {
    return previewImport(input, { ...ctx(), findAssetsBySymbol, hasImportRef: repository.hasImportRef, listPosition: (accountId, assetId) => repository.list({ accountId, assetId }) })
  }

  // Adds every new row of a preview without errors, or nothing.
  function importCommit(input = {}) {
    const preview = importPreview(input)
    if (preview.errors) throw Object.assign(httpError(`The file has ${preview.errors} line${preview.errors === 1 ? '' : 's'} with errors; fix them first.`, 400), { preview })
    const fresh = preview.rows.filter((row) => row.transaction && !row.duplicate)
    inTransaction(db, () => {
      for (const row of fresh) repository.insert({ ...row.transaction, importRef: row.ref })
    })
    onChanged([...new Set(fresh.map((row) => row.transaction.assetId))])
    return { added: fresh.length, duplicates: preview.duplicates }
  }

  return {
    list, get, create, update, confirmPrice, remove, importPreview, importCommit,
    // The buys recorded from one of the owner's decisions, oldest first.
    fromDecision: (decisionId) => repository.fromDecision(decisionId).map(toTransaction),
    rows: () => repository.list(),
    firstDates: repository.firstDates,
    earliestDate: repository.earliestDate,
    countForAsset: repository.countForAsset,
    countForAccount: repository.countForAccount
  }
}
