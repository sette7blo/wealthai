// The pause before buying: the business, the price against your value, the
// weight it would have, and why. What is decided is kept, bought or not.
// Omaha speaks only when asked, and gets weights, never units or amounts.
// instruction.md 10.3.
import { openAdviser } from '../shared/adviser-api.js'
import { getPurchaseReview, keepDecision, type PurchaseReview } from '../shared/decisions-api.js'
import { wholePercent } from '../shared/check-box.js'
import { el } from '../shared/dom.js'
import { amount } from '../shared/figures.js'
import { money, percent, shortDate } from '../shared/money.js'
import { funnelText } from '../shared/owner-api.js'
import { openSheet } from '../shared/sheet.js'
import type { Asset } from '../shared/wealth-api.js'
import { errorText, field } from './asset-sheets.js'
import { reviewText } from './value-history.js'
import { fundCheckRows } from './fund-check.js'
import { checkGroups } from './check-groups.js'

export function priceText(review: Pick<PurchaseReview, 'price' | 'priceDate' | 'currency' | 'valueEstimate' | 'marginOfSafety' | 'marginWanted'>): string {
  if (review.price === null) return 'No price is known yet.'
  const price = `${money(review.price, review.currency, { isPrice: true })}${review.priceDate ? ` on ${shortDate(review.priceDate)}` : ''}`
  if (review.valueEstimate === null || review.marginOfSafety === null) return `${price}. You have not set your value, so nothing says whether that is cheap.`
  const margin = review.marginOfSafety
  const wanted = review.marginWanted > 0 ? ` You want ${wholePercent(review.marginWanted)} below.` : ''
  return `${price}, ${percent(Math.abs(margin))} ${margin >= 0 ? 'below' : 'above'} your value of ${money(review.valueEstimate, review.currency, { isPrice: true })}.${wanted}`
}

export function weightText(review: Pick<PurchaseReview, 'weight' | 'weightAfter'>): string {
  const now = review.weight === null ? 'Its weight is unknown' : review.weight === 0 ? 'You own none now' : `It is ${percent(review.weight)} of your portfolio now`
  return review.weightAfter === null ? `${now}.` : `${now}, and would be ${percent(review.weightAfter)}.`
}

// Weights only: units and amounts would say what the owner keeps to himself.
export function omahaQuestion(symbol: string, review: Pick<PurchaseReview, 'weight' | 'weightAfter'> | null, reason: string): string {
  const size = review?.weightAfter ? ` It would go from ${percent(review.weight ?? 0)} to ${percent(review.weightAfter)} of my portfolio.` : ''
  const why = reason.trim() ? ` My reason: ${reason.trim()}` : ''
  return `I am thinking of buying ${symbol}.${size}${why} What could go wrong, and would you buy it?`
}

export interface ReviewOptions { adviser: boolean, onSetValue: () => void, onKept: () => void }

export function openPurchaseReview(asset: Asset, options: ReviewOptions): void {
  const units = el('input', { class: 'input', type: 'number', step: 'any', min: 0, inputmode: 'decimal', placeholder: 'Optional' })
  const why = el('textarea', { class: 'textarea', rows: 3, maxlength: 500, placeholder: 'What makes this a good or a bad purchase at this price?' })
  const message = el('p', { class: 'field-error', role: 'alert' })
  const known = el('div', { class: 'review-known' }, el('p', { class: 'muted', text: 'Loading what is known...' }))
  const weight = el('p', { class: 'field-hint', 'aria-live': 'polite' })
  let review: PurchaseReview | null = null

  const drawKnown = (current: PurchaseReview): void => {
    const setValue = el('button', { type: 'button', class: 'link-button', text: current.valueEstimate === null ? 'Set your value' : 'Check your value' })
    setValue.addEventListener('click', () => {
      dialog.close()
      options.onSetValue()
    })
    const thesis = asset.thesis?.trim()
    known.replaceChildren(
      current.fundCheck ? el('section', { class: 'review-part' }, el('h3', { class: 'owner-label', text: 'The fund' }), ...fundCheckRows(current.fundCheck)) : '',
      asset.kind !== 'stock' ? '' : el('section', { class: 'review-part' },
        el('h3', { class: 'owner-label', text: current.checklist ? `Checklist: ${funnelText(current.checklist)}` : 'Checklist' }),
        ...(current.checklist ? checkGroups(current.checklist) : [el('p', { class: 'muted', text: 'No business figures for this listing yet, so the checklist cannot help.' })])),
      el('section', { class: 'review-part' }, el('h3', { class: 'owner-label', text: 'The price' }),
        el('p', {}, `${priceText(current)} `, current.valueEstimate === null ? setValue : ''),
        current.valueReview ? el('p', { class: 'message message--warning' }, `${reviewText(current.valueReview)} `, setValue) : ''),
      thesis ? el('section', { class: 'review-part' }, el('h3', { class: 'owner-label', text: 'What you wrote about it' }), el('p', { class: 'owner-thesis', text: thesis })) : '')
  }
  const drawWeight = (current: PurchaseReview): void => {
    weight.replaceChildren(weightText(current), ...(current.costBase === null ? [] : [
      ' About ', amount(current.costBase, current.baseCurrency),
      ...(current.newMoneyBase ? [', of which ', amount(current.newMoneyBase, current.baseCurrency), ' more than the cash you track'] : [', from the cash you track']), '.']))
  }

  // The latest number typed wins, whichever answer comes last.
  let asked = 0
  const load = (): void => {
    const turn = ++asked
    getPurchaseReview(asset.id, Number(units.value) > 0 ? Number(units.value) : null).then((next) => {
      if (turn !== asked) return
      if (!review) drawKnown(next)
      review = next
      drawWeight(next)
    }, (error) => {
      if (turn !== asked) return
      if (!review) known.replaceChildren()
      weight.textContent = errorText(error)
    })
  }
  why.addEventListener('input', () => { message.textContent = '' })
  let timer = 0
  units.addEventListener('input', () => {
    window.clearTimeout(timer)
    timer = window.setTimeout(load, 250)
  })

  const choose = (choice: 'buy' | 'pass', label: string, tone: string): HTMLButtonElement => {
    const button = el('button', { type: 'button', class: `button ${tone}`.trim(), text: label })
    button.addEventListener('click', async () => {
      if (!why.value.trim()) {
        message.textContent = 'Write why first, in a sentence.'
        why.focus()
        return
      }
      buy.disabled = pass.disabled = true
      message.textContent = ''
      try {
        await keepDecision({ assetId: asset.id, choice, reason: why.value, quantity: Number(units.value) > 0 ? Number(units.value) : null })
        dialog.close()
        options.onKept()
      } catch (error) {
        message.textContent = errorText(error)
        buy.disabled = pass.disabled = false
      }
    })
    return button
  }
  const pass = choose('pass', 'Not now', '')
  const buy = choose('buy', 'Buy it', 'button--accent')
  const ask = el('button', { type: 'button', class: 'button button--small', text: 'Ask Omaha' })
  // Its sheet opens over this one, so what was typed stays.
  ask.addEventListener('click', () => openAdviser({ focus: { kind: 'asset', id: asset.id }, question: omahaQuestion(asset.symbol, review, why.value) }))

  const content = el('div', { class: 'review' }, known,
    el('section', { class: 'review-part' }, field('Units you would buy', units), weight),
    field('Why, in a sentence', why, 'Kept with today\'s price, your value, the checklist and the weight, whichever you choose. No order is placed.'),
    options.adviser ? el('div', { class: 'row' }, ask) : '', message)
  const dialog = openSheet({ title: `Before buying ${asset.symbol}`, content, footer: [pass, buy], onClose: () => window.clearTimeout(timer) })
  load()
}
