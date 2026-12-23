// The owner's sections of an asset's page: why you own it with your own
// value and its margin of safety, then for a stock the business
// (business.ts) and what Omaha knows about it (omaha-knows.ts). Facts and
// your notes; no score. instruction.md 10.3.
import { el } from '../shared/dom.js'
import { infoButton } from '../shared/figures.js'
import { money, percent, shortDate } from '../shared/money.js'
import { getOwnerView, type OwnerView } from '../shared/owner-api.js'
import { openAdviser, REASON_EVENT } from '../shared/adviser-api.js'
import { getAsset, updateAsset, type Asset } from '../shared/wealth-api.js'
import { errorText, field } from './asset-sheets.js'
import { iconButton } from '../shared/page-chrome.js'
import { openSheet } from '../shared/sheet.js'
import { reviewNote, valueHistory } from './value-history.js'
import { fundCheckSection } from './fund-check.js'
import { businessFigures, testsInfo } from './business.js'
import { omahaKnows } from './omaha-knows.js'

type Focus = 'thesis' | 'value'

// Both of your notes in one sheet: the reason in your words and your value
// per share. Emptying a field clears it.
function openOwnerSheet(asset: Asset, held: boolean, focus: Focus, onSaved: (asset: Asset) => void): void {
  const placeholder = asset.kind === 'stock'
    ? `What the business does, why it will earn more in ten years, ${held ? 'what would make you sell' : 'what price you would pay'}.`
    : `What it is for in your portfolio, why you expect it to hold its value, ${held ? 'what would make you sell' : 'what price you would pay'}.`
  const area = el('textarea', { class: 'textarea', rows: 6, maxlength: 2000, placeholder })
  area.value = asset.thesis ?? ''
  const value = el('input', { class: 'input', type: 'number', step: 'any', min: 0, inputmode: 'decimal', value: asset.valueEstimate ?? '', placeholder: 'Per share' })
  const message = el('p', { class: 'field-error', role: 'alert' })
  const save = el('button', { type: 'submit', class: 'button button--accent', text: 'Save', form: 'owner-notes' })
  const form = el('form', { class: 'form-grid', id: 'owner-notes' },
    field('In your words', area, held ? 'Shown again when you record a sale.' : 'Kept when you buy, and shown again when you sell.', true),
    field(`Your value per share, ${asset.currency}`, value, 'Your own estimate of what one share is worth. Wealthai never makes one.', true),
    el('div', { class: 'field--wide' }, message))
  const dialog = openSheet({ title: held ? `Why you own ${asset.symbol}` : `Why you would buy ${asset.symbol}`, content: form, footer: [save] })
  ;(focus === 'value' ? value : area).focus()
  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    save.disabled = true
    try {
      const saved = await updateAsset(asset.id, { thesis: area.value, valueEstimate: value.value === '' ? null : Number(value.value) })
      dialog.close()
      onSaved(saved)
    } catch (error) {
      message.textContent = errorText(error)
      save.disabled = false
    }
  })
}

// Your value per share against the price, or an invitation to set one.
function estimateBlock(asset: Asset, view: OwnerView, edit: (focus: Focus) => void, onSaved: (asset: Asset) => void): HTMLElement {
  const label = el('h3', { class: 'owner-label', text: `Your value per share, ${asset.currency}` })
  if (asset.valueEstimate === null) {
    const set = el('button', { type: 'button', class: 'button button--small', text: 'Set your value' })
    set.addEventListener('click', () => edit('value'))
    return el('div', { class: 'owner-note' }, label,
      el('p', { class: 'field-hint', text: 'Your own estimate of what one share is worth, to set the price against. Wealthai never makes one.' }),
      el('div', { class: 'row' }, set),
      valueHistory(view.valueHistory))
  }
  const margin = view.marginOfSafety
  return el('div', { class: 'owner-note' }, label,
    el('p', { class: 'owner-value' }, money(asset.valueEstimate, asset.currency, { isPrice: true })),
    el('p', { class: `field-hint${margin !== null && margin >= 0 ? ' margin-below' : ''}`, text: [
      margin === null ? '' : `The price is ${percent(Math.abs(margin))} ${margin >= 0 ? 'below' : 'above'} it. `,
      asset.valueEstimateDate ? `Set ${shortDate(asset.valueEstimateDate)}${asset.valueConfirmedDate ? `, still right on ${shortDate(asset.valueConfirmedDate)}` : ''}.` : ''
    ].join('').trim() }),
    reviewNote(asset, view.valueReview, () => edit('value'), onSaved),
    valueHistory(view.valueHistory))
}

// An empty box is hard to fill: Omaha asks, and drafts it from the answers.
function askMe(asset: Asset): HTMLElement {
  const button = el('button', { type: 'button', class: 'button button--small button--quiet', text: 'Let Omaha ask you' })
  button.addEventListener('click', () => openAdviser({ focus: { kind: 'asset', id: asset.id }, question: 'Help me write my reason for this one, by asking me.' }))
  return button
}

// Held, the reason is why you own it and what would make you sell; watched
// only, it is the case for buying, written before you buy. Omaha
// questions a written reason against the business.
function thesisBlock(asset: Asset, edit: (focus: Focus) => void, adviser: boolean, held: boolean): HTMLElement {
  const label = el('h3', { class: 'owner-label', text: 'In your words' })
  const thesis = asset.thesis?.trim()
  if (!thesis) {
    const write = el('button', { type: 'button', class: 'button button--small', text: held ? 'Write why you own it' : 'Write why you would buy it' })
    write.addEventListener('click', () => edit('thesis'))
    return el('div', { class: 'owner-note' }, label,
      el('p', { class: 'field-hint', text: held
        ? 'What the business does, why it will be worth more in ten years, and what would make you sell. Shown again when you record a sale.'
        : 'The case for buying, written before you buy: kept when you buy, and shown again when you sell.' }),
      el('div', { class: 'row' }, write, adviser ? askMe(asset) : ''))
  }
  const test = el('button', { type: 'button', class: 'button button--small', text: 'Test it with Omaha' })
  test.addEventListener('click', () => openAdviser({ focus: { kind: 'asset', id: asset.id }, thesis: true }))
  return el('div', { class: 'owner-note' }, label,
    el('p', { class: 'owner-thesis', text: thesis }),
    adviser && asset.kind === 'stock' ? el('div', { class: 'row' }, test) : '')
}

// Three sections from one owner view: why you own it (the reason written,
// then your value per share against the price), the business's figures and
// what Omaha knows about it.
// A fund has its own check instead of the business; a coin has neither.
// adviser: Omaha is set up and on, so the thesis can be tested.
// held: units are held; otherwise the asset is a candidate (watched or sold).
export function ownerSections(asset: Asset, onSaved: (asset: Asset) => void, options: { adviser?: boolean, held?: boolean, onSetMer?: () => void } = {}): { reasons: HTMLElement, business: HTMLElement | '', knows: HTMLElement | '', editValue: () => void } {
  const held = options.held !== false
  const notes = el('div', { class: 'owner-notes' })
  const reasons = el('section', { class: 'panel owner' }, el('div', { class: 'panel-head' }, el('h2', { text: held ? 'Why you own it' : 'Why you would buy it' })), notes)
  const figures = el('div', { class: 'owner-body' })
  const title = el('h2', { class: 'owner-title', text: 'The business' })
  const business: HTMLElement | '' = asset.kind === 'etf' || asset.kind === 'fund' ? el('div', { class: 'owner-fund' }) : asset.kind === 'stock' ? el('section', { class: 'panel owner' }, el('div', { class: 'panel-head' }, title, el('a', { class: 'button button--small', href: `/compare?assets=${asset.id}`, text: 'Compare' })), figures) : ''
  const knows = asset.kind === 'stock' ? el('section', { class: 'panel owner', hidden: true }) : ''
  const edit = (focus: Focus): void => openOwnerSheet(asset, held, focus, onSaved)
  const head = reasons.querySelector('.panel-head')!
  // A reason saved in the chat over this page shows at once.
  const saved = (event: Event): void => {
    if (!reasons.isConnected) window.removeEventListener(REASON_EVENT, saved)
    else if ((event as CustomEvent<number>).detail === asset.id) {
      window.removeEventListener(REASON_EVENT, saved)
      getAsset(asset.id).then(onSaved, () => {})
    }
  }
  window.addEventListener(REASON_EVENT, saved)
  getOwnerView(asset.id).then((view) => {
    // Once either is written, the pencil changes both.
    if (asset.thesis?.trim() || asset.valueEstimate !== null) {
      const pencil = iconButton('edit', held ? 'Edit why you own it' : 'Edit why you would buy it')
      pencil.addEventListener('click', () => edit('thesis'))
      head.append(pencil)
    }
    notes.replaceChildren(thesisBlock(asset, edit, options.adviser === true, held), estimateBlock(asset, view, edit, onSaved))
    if (view.fundCheck && business) {
      business.replaceChildren(fundCheckSection(view.fundCheck, options.onSetMer ?? (() => {})))
      return
    }
    if (!business || !knows) return
    const known = omahaKnows(asset, knows, { adviser: options.adviser === true, reportYears: view.figures?.reportYears ?? [], lastYear: view.figures?.years[0]?.periodEnd ?? null, onYears: () => onSaved(asset) })
    if (view.checklist) title.append(infoButton('the tests', testsInfo(view.bondYield)))
    figures.replaceChildren(businessFigures(asset, view, known.addYear))
  }, (error) => notes.replaceChildren(el('p', { class: 'field-error', text: errorText(error) })))
  return { reasons, business, knows, editValue: () => edit('value') }
}
