// Your value per share over time: why it needs checking, and what it was
// before, beside the price of each day. instruction.md 10.3.
import { el } from '../shared/dom.js'
import { money, percent, shortDate } from '../shared/money.js'
import { confirmValue, type ValueEntry, type ValueReview } from '../shared/owner-api.js'
import type { Asset } from '../shared/wealth-api.js'
import { errorText } from './asset-sheets.js'

export function reviewText(review: ValueReview): string {
  if (review.reason === 'results') return `The company reported results on ${shortDate(review.date!)}, after your value of ${shortDate(review.valuedOn)}. Does it still hold?`
  if (review.reason === 'year') return `A fiscal year ended on ${shortDate(review.date!)}, after your value of ${shortDate(review.valuedOn)}. Does it still hold?`
  return `Your value is from ${shortDate(review.valuedOn)}, more than a year ago. Does it still hold?`
}

export function reviewNote(asset: Asset, review: ValueReview | null, change: () => void, onSaved: (asset: Asset) => void): HTMLElement | '' {
  if (!review) return ''
  const right = el('button', { type: 'button', class: 'button button--small', text: 'Still right' })
  const edit = el('button', { type: 'button', class: 'button button--small button--quiet', text: 'Change it' })
  const status = el('p', { class: 'field-error', role: 'alert' })
  edit.addEventListener('click', change)
  right.addEventListener('click', () => {
    right.disabled = true
    confirmValue(asset.id).then(onSaved, (error) => {
      status.textContent = errorText(error)
      right.disabled = false
    })
  })
  return el('div', { class: 'message message--warning value-review', role: 'note' }, el('p', { text: reviewText(review) }), el('div', { class: 'row' }, right, edit), status)
}

const ACTIONS: Record<ValueEntry['action'], string> = { set: 'Set to', confirmed: 'Kept at', removed: 'Removed' }

export function entryText(entry: ValueEntry): string {
  const what = entry.value === null ? ACTIONS.removed : `${ACTIONS[entry.action]} ${money(entry.value, entry.currency, { isPrice: true })}`
  if (entry.price === null) return what
  const margin = entry.value ? 1 - entry.price / entry.value : null
  const price = money(entry.price, entry.currency, { isPrice: true })
  return `${what}, price ${price}${margin === null ? '' : ` (${percent(Math.abs(margin))} ${margin >= 0 ? 'below' : 'above'})`}`
}

// Nothing to compare with one entry only.
export function valueHistory(entries: ValueEntry[]): HTMLElement | '' {
  if (entries.length < 2) return ''
  return el('details', { class: 'value-history' },
    el('summary', { text: `Your value over time (${entries.length})` }),
    el('ul', {}, ...entries.map((entry) => el('li', {}, el('span', { class: 'muted', text: shortDate(entry.date) }), el('span', { class: 'num', text: entryText(entry) })))))
}
