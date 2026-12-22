// The owner's decisions to buy something, or not to, kept with what was known
// that day: the price, their value, the checklist and the weight. A record,
// so it is never edited; it can be deleted. instruction.md 9.16.
import { createDecisionRepository } from '../db/repositories/decisions.js'
import { amount, id as cleanId, oneOf, text } from '../shared/fields.js'
import { httpError } from '../shared/http.js'

export const CHOICES = ['buy', 'pass']
const REASON_MAX = 500

export function createDecisionService(db, { review, buysOf = () => [], today }) {
  const repository = createDecisionRepository(db)

  const toDecision = (row) => ({
    id: Number(row.id),
    assetId: Number(row.asset_id),
    date: row.date,
    choice: row.choice,
    reason: row.reason,
    quantity: row.quantity,
    price: row.price,
    priceDate: row.price_date,
    currency: row.currency,
    valueEstimate: row.value_estimate,
    marginWanted: row.margin_wanted,
    checklist: row.checklist === null ? null : JSON.parse(row.checklist),
    weight: row.weight,
    weightAfter: row.weight_after
  })
  const withBuys = (decision) => ({ ...decision, buys: buysOf(decision.id).map(({ id, date, quantity, price, currency }) => ({ id, date, quantity, price, currency })) })

  function find(id) {
    const row = repository.get(id)
    return row ? toDecision(row) : null
  }

  const list = ({ assetId = null } = {}) => repository.list(assetId).map(toDecision).map(withBuys)

  // Only the choice, the reason and the units are the owner's to give.
  function create(input = {}) {
    const assetId = cleanId(input.assetId, 'assetId')
    const choice = oneOf(input.choice, 'choice', CHOICES)
    const reason = text(input.reason, 'reason', { max: REASON_MAX })
    if (!reason) throw httpError('Write why, in a sentence', 400)
    const quantity = amount(input.quantity ?? 0, 'quantity') || null
    const known = review(assetId, quantity)
    return withBuys(toDecision(repository.insert({
      assetId, date: today(), choice, reason, quantity,
      price: known.price, priceDate: known.priceDate, currency: known.currency,
      valueEstimate: known.valueEstimate, marginWanted: known.marginWanted,
      checklist: known.checklist ? JSON.stringify(known.checklist) : null,
      weight: known.weight, weightAfter: known.weightAfter
    })))
  }

  // The buys recorded from it stay, without it.
  function remove(id) {
    if (!repository.remove(id)) throw httpError('Decision not found', 404)
  }

  return { find, list, create, remove }
}
