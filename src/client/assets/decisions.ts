// Your decisions about an asset, bought or not, newest first, each with what
// was known that day; and the review that makes one. instruction.md 10.3.
import { deleteDecision, listDecisions, type Decision } from '../shared/decisions-api.js'
import { el } from '../shared/dom.js'
import { money, percent, quantity, shortDate } from '../shared/money.js'
import { funnelText } from '../shared/owner-api.js'
import type { Asset } from '../shared/wealth-api.js'
import { errorText } from './asset-sheets.js'
import { openPurchaseReview } from './purchase-review.js'

// What was known that day, in one line; weights are shown everywhere, units
// are not repeated here.
export function decisionFacts(decision: Decision): string {
  const yours = decision.valueEstimate === null ? null : money(decision.valueEstimate, decision.currency, { isPrice: true })
  const price = decision.price === null ? null : `price ${money(decision.price, decision.currency, { isPrice: true })}`
  const margin = decision.price !== null && decision.valueEstimate ? 1 - decision.price / decision.valueEstimate : null
  const value = yours === null ? 'no value set'
    : margin === null ? `your value ${yours}` : `${percent(Math.abs(margin))} ${margin >= 0 ? 'below' : 'above'} your value of ${yours}`
  const weight = decision.weightAfter === null ? null : `weight ${percent(decision.weight ?? 0)} to ${percent(decision.weightAfter)}`
  const text = [price, value, weight].filter(Boolean).join(', ')
  return `${text[0].toUpperCase()}${text.slice(1)}.${decision.checklist ? ` ${funnelText(decision.checklist)}.` : ''}`
}

export interface DecisionOptions { adviser: boolean, onSetValue: () => void, onRecord: (decision: Decision) => void }

export function decisionsSection(asset: Asset, options: DecisionOptions): HTMLElement {
  const review = el('button', { type: 'button', class: 'button button--small', text: 'Review a purchase' })
  const list = el('div', { class: 'decisions' })
  const status = el('p', { class: 'field-error', role: 'status' })
  review.addEventListener('click', () => openPurchaseReview(asset, { adviser: options.adviser, onSetValue: options.onSetValue, onKept: load }))

  const row = (decision: Decision): HTMLElement => {
    const remove = el('button', { type: 'button', class: 'button button--small button--quiet', text: 'Delete', 'aria-label': `Delete the decision of ${shortDate(decision.date)}` })
    remove.addEventListener('click', async () => {
      if (!window.confirm('Delete this decision? Purchases recorded from it stay.')) return
      remove.disabled = true
      try {
        await deleteDecision(decision.id)
        load()
      } catch (error) {
        status.textContent = errorText(error)
        remove.disabled = false
      }
    })
    const record = el('button', { type: 'button', class: 'button button--small', text: 'Record the purchase' })
    record.addEventListener('click', () => options.onRecord(decision))
    return el('li', { class: 'decision' },
      el('p', { class: 'decision__head' }, el('strong', { text: decision.choice === 'buy' ? 'Decided to buy' : 'Decided not to buy' }), el('span', { class: 'muted', text: shortDate(decision.date) })),
      el('p', { class: 'owner-thesis', text: decision.reason }),
      el('p', { class: 'field-hint', text: decisionFacts(decision) }),
      ...decision.buys.map((buy) => el('p', { class: 'field-hint' }, 'Bought ', el('span', { text: quantity(buy.quantity) }), ` at ${money(buy.price, buy.currency, { isPrice: true })} on ${shortDate(buy.date)}.`)),
      el('div', { class: 'row' }, decision.choice === 'buy' && !decision.buys.length ? record : '', remove))
  }
  const load = (): void => {
    listDecisions(asset.id).then((decisions) => {
      list.replaceChildren(decisions.length
        ? el('ul', { class: 'decision-list' }, ...decisions.map(row))
        : el('p', { class: 'field-hint', text: 'Before you buy, look at the business, the price against your value and the weight it would have, and write why. Deciding not to buy is kept too.' }))
    }, (error) => { status.textContent = errorText(error) })
  }
  load()
  return el('section', { class: 'panel' }, el('div', { class: 'panel-head' }, el('h2', { text: 'Your decisions' }), review), list, status)
}
