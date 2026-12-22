// What each transaction type needs. instruction.md 7.1.
import { amount, currencyCode, id, isoDate, oneOf, text } from '../shared/fields.js'
import { httpError } from '../shared/http.js'

export const TYPES = ['buy', 'sell', 'dividend', 'interest', 'fee', 'deposit', 'withdrawal', 'transfer_in', 'transfer_out', 'split', 'reward']
// Units of an asset change hands; amounts are in the asset's currency.
export const TRADES = ['buy', 'sell', 'transfer_in', 'transfer_out', 'reward']
const CASH = ['dividend', 'interest', 'fee', 'deposit', 'withdrawal']
const NEEDS_ASSET = [...TRADES, 'split', 'dividend']
const NO_ASSET = ['deposit', 'withdrawal']
const WITHHELD = ['dividend', 'interest']

// ctx: { account(id) -> row or null, asset(id) -> row or null, today,
// decision(id) -> decision or null }
export function cleanTransaction(input, ctx) {
  const type = oneOf(input.type, 'type', TYPES)
  const accountId = id(input.accountId, 'accountId')
  const account = ctx.account(accountId)
  if (!account) throw httpError('accountId does not name an account', 400)

  let asset = null
  if (NO_ASSET.includes(type)) {
    if (input.assetId !== undefined && input.assetId !== null) throw httpError(`A ${type} has no asset`, 400)
  } else if (input.assetId !== undefined && input.assetId !== null) {
    asset = ctx.asset(id(input.assetId, 'assetId'))
    if (!asset) throw httpError('assetId does not name an asset', 400)
  } else if (NEEDS_ASSET.includes(type)) {
    throw httpError(`A ${type.replace('_', ' ')} needs an asset`, 400)
  }

  const date = isoDate(input.date)
  if (date > ctx.today) throw httpError('date cannot be in the future', 400)
  const note = text(input.note, 'note', { max: 500 })

  if (TRADES.includes(type)) {
    if (input.currency && currencyCode(input.currency) !== asset.currency) throw httpError(`Trades of ${asset.symbol} are in ${asset.currency}`, 400)
    const quantity = amount(input.quantity, 'quantity', { required: true })
    if (quantity <= 0) throw httpError('quantity must be more than 0', 400)
    const price = amount(input.price, 'price', { required: type === 'buy' || type === 'sell' })
    return { accountId, assetId: asset.id, type, date, quantity, price, amount: 0, fee: amount(input.fee, 'fee'), currency: asset.currency, note, decisionId: decisionOf(input, type, asset, ctx) }
  }

  if (type === 'split') {
    const ratio = amount(input.quantity, 'quantity (the split ratio)', { required: true })
    if (ratio <= 0) throw httpError('A split ratio must be more than 0 (2 for two-for-one)', 400)
    return { accountId, assetId: asset.id, type, date, quantity: ratio, price: 0, amount: 0, fee: 0, currency: asset.currency, note }
  }

  if (CASH.includes(type)) {
    const value = amount(input.amount, 'amount', { required: true })
    if (value <= 0) throw httpError('amount must be more than 0', 400)
    const fee = WITHHELD.includes(type) ? amount(input.fee, 'fee (withheld)') : 0
    if (fee > value) throw httpError('The withheld amount cannot be more than the amount', 400)
    const fallback = type === 'dividend' ? asset.currency : account.currency
    return { accountId, assetId: asset?.id ?? null, type, date, quantity: 0, price: 0, amount: value, fee, currency: currencyCode(input.currency ?? fallback), note }
  }
  throw httpError('Unknown transaction type', 400)
}

// The decision a buy came from: one to buy, of the same asset.
function decisionOf(input, type, asset, ctx) {
  if (input.decisionId === undefined || input.decisionId === null) return null
  if (type !== 'buy') throw httpError('Only a buy has a decision', 400)
  const decision = ctx.decision(id(input.decisionId, 'decisionId'))
  if (!decision || decision.assetId !== asset.id || decision.choice !== 'buy') throw httpError(`decisionId does not name a decision to buy ${asset.symbol}`, 400)
  return decision.id
}

export function toTransaction(row) {
  return {
    id: Number(row.id),
    accountId: Number(row.account_id),
    assetId: row.asset_id === null ? null : Number(row.asset_id),
    type: row.type,
    date: row.date,
    quantity: row.quantity,
    price: row.price,
    amount: row.amount,
    fee: row.fee,
    currency: row.currency,
    note: row.note ?? null,
    imported: Boolean(row.import_ref),
    decisionId: row.decision_id === null || row.decision_id === undefined ? null : Number(row.decision_id)
  }
}
