// The owner's sections of an asset's page: why you own it with your own
// value and its margin of safety, then for a stock the business over the
// years, its figures per share today and the earnings you own. Facts and
// your notes; no score. instruction.md 10.3.
import { el } from '../shared/dom.js'
import { amount, pct } from '../shared/figures.js'
import { factList } from './fact-list.js'
import { money, percent, shortDate } from '../shared/money.js'
import { getOwnerView, type BusinessYear, type OwnerView } from '../shared/owner-api.js'
import { openAdviser } from '../shared/adviser-api.js'
import { updateAsset, type Asset } from '../shared/wealth-api.js'
import { errorText } from './asset-sheets.js'

const SOURCES = { nasdaq: 'Nasdaq', tmx: 'TMX Money' }

// Company figures are public: they stay visible in privacy mode.
const big = (value: number | null, currency: string): string => money(value, currency, { compact: true, isPrice: true })
const times = (value: number | null): string => (value === null || !Number.isFinite(value) ? '—' : `${value.toFixed(2)}x`)

function yearsTable(years: BusinessYear[], currency: string): HTMLElement {
  const rows: Array<[string, (year: BusinessYear) => string, string?]> = [
    ['Revenue', (y) => big(y.revenue, currency)],
    ['Net income', (y) => big(y.netIncome, currency)],
    ['Owner earnings', (y) => big(y.ownerEarnings, currency), 'Cash from operations less capital spending'],
    ['Return on equity', (y) => percent(y.returnOnEquity)],
    ['Net margin', (y) => percent(y.netMargin)],
    ['Debt to equity', (y) => times(y.debtToEquity)],
    ['Bought back', (y) => big(y.boughtBack, currency), 'Shares bought back less shares issued; below zero, more issued']
  ]
  return el('div', { class: 'owner-scroll' }, el('table', { class: 'data-table owner-years' },
    el('thead', {}, el('tr', {}, el('th', { scope: 'col', text: 'Fiscal year' }), ...years.map((year) => el('th', { scope: 'col', text: year.periodEnd.slice(0, 4) })))),
    el('tbody', {}, ...rows.map(([label, value, hint]) => el('tr', {},
      el('th', { scope: 'row', text: label, title: hint ?? null }),
      ...years.map((year) => el('td', { class: 'num', text: value(year) })))))))
}

function figuresBlock(view: OwnerView): HTMLElement {
  const f = view.figures!
  const now = f.current
  const c = f.currency
  return el('div', { class: 'owner-figures' },
    f.years.length ? yearsTable(f.years, c) : '',
    factList([
      { label: 'Earnings per share', value: money(now.eps, c, { isPrice: true }), sub: now.priceEarnings ? `the price is ${now.priceEarnings.toFixed(1)} times this` : null,
        info: 'The company\'s yearly profit divided by its shares. The price over it (the P/E) is how many years of today\'s profit the price pays for.' },
      { label: 'Earnings yield', value: pct(now.earningsYield),
        info: 'What each dollar of price earns in a year: the P/E turned upside down. Compare it with a bond\'s interest rate; a stock earning less than a safe bond needs strong growth to be worth it.' },
      ...(now.ownerEarningsYield !== null ? [{ label: 'Owner earnings yield', value: pct(now.ownerEarningsYield),
        info: 'Like the earnings yield, but with owner earnings: cash from operations less what the company spends on buildings and equipment. Buffett\'s measure of the cash a business really produces for its owners.' }] : []),
      // The years table has these each year; without it, today's.
      ...(f.years.length ? [] : [
        { label: 'Return on equity', value: pct(now.returnOnEquity), sub: 'trailing',
          info: 'Profit over the owners\' money in the business (equity). A company that earns a high return year after year, without much debt, usually has a lasting advantage.' },
        { label: 'Debt to equity', value: times(now.debtToEquity),
          info: 'What the company owes for each dollar the owners have in it. Low debt lets a business ride out bad years; for banks and insurers, high figures are normal.' }]),
      ...(now.priceToBook !== null ? [{ label: 'Price to book', value: times(now.priceToBook),
        info: 'The price over the accounting value of the owners\' equity per share. A high figure means the market values the business for its earnings more than its assets.' }] : []),
      ...(view.lookThrough ? [{ label: 'Earnings you own', value: amount(view.lookThrough.earningsBase, view.currency), sub: 'a year, paid out or not',
        info: 'Your share of this company\'s yearly profit, whether it pays it to you or keeps it. What it keeps should grow the business, and your shares with it.' }] : [])
    ]),
    el('p', { class: 'field-hint', text: f.years.length
      ? `From ${SOURCES[f.source]}: the last ${f.years.length} fiscal years, in ${c}. Per-share figures use the share count implied by today's market value.`
      : `From ${SOURCES[f.source]}, current figures in ${c}.` }))
}

function estimateBlock(asset: Asset, view: OwnerView, onSaved: (asset: Asset) => void): HTMLElement {
  const input = el('input', { class: 'input', type: 'number', step: 'any', min: 0, inputmode: 'decimal', value: asset.valueEstimate ?? '', placeholder: 'Per share' })
  const save = el('button', { type: 'button', class: 'button button--small', text: 'Save' })
  const status = el('span', { class: 'settings-status', role: 'status' })
  save.addEventListener('click', async () => {
    status.textContent = 'Saving...'
    try {
      onSaved(await updateAsset(asset.id, { valueEstimate: input.value === '' ? null : Number(input.value) }))
    } catch (error) {
      status.textContent = errorText(error)
    }
  })
  const margin = view.marginOfSafety
  const line = margin === null
    ? 'Your own estimate of what one share is worth. Wealthai never makes one.'
    : `${percent(Math.abs(margin))} ${margin >= 0 ? 'below' : 'above'} your value of ${money(asset.valueEstimate, asset.currency, { isPrice: true })}, set ${shortDate(asset.valueEstimateDate)}.`
  return el('div', { class: 'owner-note' },
    el('label', { class: 'field' }, el('span', { class: 'field-label', text: `Your value per share, ${asset.currency}` }),
      el('span', { class: 'owner-inline' }, input, save), status),
    el('p', { class: `field-hint${margin !== null && margin >= 0 ? ' margin-below' : ''}`, text: margin === null ? line : `The price is ${line}` }))
}

// The Adviser questions the saved reason against the business; with none
// written yet, the button asks for one first.
function thesisTest(asset: Asset, area: HTMLTextAreaElement, status: HTMLElement, held: boolean): HTMLElement {
  const button = el('button', { type: 'button', class: 'button button--small', text: 'Test it with the Adviser' })
  button.addEventListener('click', () => {
    if (!asset.thesis?.trim()) {
      status.textContent = `Write why you ${held ? 'own' : 'would buy'} it and save it first.`
      area.focus()
      return
    }
    if (area.value.trim() !== asset.thesis.trim()) {
      status.textContent = 'Save your changes first, so the Adviser reads them.'
      return
    }
    openAdviser({ focus: { kind: 'asset', id: asset.id }, thesis: true })
  })
  return button
}

// Held, the reason is why you own it and what would make you sell; watched
// only, it is the case for buying, written before you buy.
function thesisBlock(asset: Asset, onSaved: (asset: Asset) => void, adviser: boolean, held: boolean): HTMLElement {
  const placeholder = asset.kind === 'stock'
    ? `What the business does, why it will earn more in ten years, ${held ? 'what would make you sell' : 'what price you would pay'}.`
    : `What it is for in your portfolio, why you expect it to hold its value, ${held ? 'what would make you sell' : 'what price you would pay'}.`
  const area = el('textarea', { class: 'textarea', rows: 4, maxlength: 2000, placeholder })
  area.value = asset.thesis ?? ''
  const save = el('button', { type: 'button', class: 'button button--small', text: 'Save' })
  const status = el('span', { class: 'settings-status', role: 'status' })
  save.addEventListener('click', async () => {
    status.textContent = 'Saving...'
    try {
      onSaved(await updateAsset(asset.id, { thesis: area.value }))
    } catch (error) {
      status.textContent = errorText(error)
    }
  })
  return el('div', { class: 'owner-note' },
    el('label', { class: 'field' }, el('span', { class: 'field-label', text: 'In your words' }), area),
    el('div', { class: 'row' }, save, adviser && asset.kind === 'stock' ? thesisTest(asset, area, status, held) : '', status),
    el('p', { class: 'field-hint', text: held ? 'Shown again when you record a sale.' : 'Kept when you buy, and shown again when you sell.' }))
}

// Two sections from one owner view: why you own it (the reason written,
// then your value per share against the price) and the business's figures.
// The business is left out for funds and coins, which have none.
// adviser: the Adviser is set up and on, so the thesis can be tested.
// held: units are held; otherwise the asset is a candidate (watched or sold).
export function ownerSections(asset: Asset, onSaved: (asset: Asset) => void, options: { adviser?: boolean, held?: boolean } = {}): { reasons: HTMLElement, business: HTMLElement | '' } {
  const held = options.held !== false
  const notes = el('div', { class: 'owner-notes' })
  const reasons = el('section', { class: 'panel owner' }, el('div', { class: 'panel-head' }, el('h2', { text: held ? 'Why you own it' : 'Why you would buy it' })), notes)
  const figures = el('div', { class: 'owner-body' })
  const business = asset.kind === 'stock' ? el('section', { class: 'panel owner' }, el('div', { class: 'panel-head' }, el('h2', { text: 'The business' })), figures) : ''
  getOwnerView(asset.id).then((view) => {
    notes.replaceChildren(thesisBlock(asset, onSaved, options.adviser === true, held), estimateBlock(asset, view, onSaved))
    figures.replaceChildren(view.figures ? figuresBlock(view) : el('p', { class: 'muted', text: 'Business figures are not available for this listing yet: they come from Nasdaq (US listings) and TMX (Toronto), refreshed monthly.' }))
  }, (error) => notes.replaceChildren(el('p', { class: 'field-error', text: errorText(error) })))
  return { reasons, business }
}
