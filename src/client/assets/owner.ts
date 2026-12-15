// The owner's sections of an asset's page: why you own it with your own
// value and its margin of safety, then for a stock the business over the
// years, its figures per share today and the earnings you own. Facts and
// your notes; no score. instruction.md 10.3.
import { el } from '../shared/dom.js'
import { amount, pct } from '../shared/figures.js'
import { factList } from './fact-list.js'
import { money, percent, shortDate } from '../shared/money.js'
import { CHECK_LABELS, FIGURE_SOURCES, STAGE_NAMES, funnelText, getOwnerView, type BusinessYear, type CheckTest, type FigureSource, type OwnerView } from '../shared/owner-api.js'
import { openAdviser } from '../shared/adviser-api.js'
import { updateAsset, type Asset } from '../shared/wealth-api.js'
import { errorText, field } from './asset-sheets.js'
import { iconButton } from '../shared/page-chrome.js'
import { openSheet } from '../shared/sheet.js'

// Company figures are public: they stay visible in privacy mode.
const big = (value: number | null, currency: string): string => money(value, currency, { compact: true, isPrice: true })
const times = (value: number | null): string => (value === null || !Number.isFinite(value) ? '—' : `${value.toFixed(2)}x`)

function yearsTable(years: BusinessYear[], currency: string): HTMLElement {
  const oneTime = years.some((y) => y.normalizedIncome !== null) ? ' before one-time items' : ''
  const rows: Array<[string, (year: BusinessYear) => string, string?]> = [
    ['Revenue', (y) => big(y.revenue, currency)],
    ['Net income', (y) => big(y.netIncome, currency)],
    ...(years.some((y) => y.normalizedIncome !== null)
      ? [['Before one-time items', (y: BusinessYear) => big(y.normalizedIncome, currency), 'Net income without one-time gains and losses, such as a gain on debt or a write-off'] as [string, (year: BusinessYear) => string, string]]
      : []),
    ['Owner earnings, estimated', (y) => big(y.ownerEarnings, currency), 'Buffett\'s, as your guide writes it: income before one-time items, plus depreciation, less the capital spending estimated to maintain the business (not to grow it), plus or minus the change in working capital, less lease payments where rent is not already a cost. Shares paid to staff stay a cost'],
    ['Depreciation', (y) => big(y.depreciation, currency), 'Depreciation and amortization: charged against income without cash leaving that year'],
    ['Working capital', (y) => big(y.workingCapitalChange, currency), 'Cash freed from (above zero) or tied up in (below zero) stock, unpaid customer bills and supplier bills over the year'],
    ...(years.some((y) => y.leasePayments !== null)
      ? [['Lease payments, estimated', (y: BusinessYear) => big(y.leasePayments, currency), 'Lease principal paid, taken off owner earnings: this company reports under IFRS (outside the United States), where rent is not a cost in income. Estimated as the lease principal due within a year at the year\'s start'] as [string, (year: BusinessYear) => string, string]]
      : []),
    ['Capital spending', (y) => big(y.capitalExpenditures, currency), 'Spent on buildings and equipment, to maintain the business and to grow it'],
    ['To maintain it, estimated', (y) => big(y.maintenanceSpending, currency), 'Capital spending less the estimated spending to grow: the plant and equipment each dollar of sales needs, on average over these years, times the year\'s growth in sales. Never less than depreciation. Unknown for the oldest year shown, which has no year before.'],
    ['Return on equity', (y) => percent(y.returnOnEquity), `Net income${oneTime} over the owners' equity`],
    ['Return on invested capital', (y) => percent(y.returnOnCapital), 'Operating earnings less tax over debt plus equity: what all the money in the business earns, so a return on equity built on debt or on buybacks shows here'],
    ['Gross margin', (y) => percent(y.grossMargin), 'Gross profit over revenue. Your guide looks for 40% or more year after year, with high-volume retail as the exception; compare with close rivals'],
    ['Net margin', (y) => percent(y.netMargin), `Net income${oneTime} over revenue. Your guide looks for 15% or more year after year, lower in high-volume retail`],
    ['Debt to equity', (y) => times(y.debtToEquity)],
    ['Interest cover', (y) => times(y.interestCover), 'Operating earnings over interest: how many times the business earns what it pays on its debt'],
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
    checklistBlock(view),
    f.years.length ? yearsTable(f.years, c) : '',
    factList([
      { label: 'Earnings per share', value: money(now.eps, c, { isPrice: true }), sub: now.priceEarnings ? `the price is ${now.priceEarnings.toFixed(1)} times this` : now.epsWithoutOneTimeItems ? 'before one-time items' : null,
        info: `The company's yearly profit divided by its shares${now.epsWithoutOneTimeItems ? ', leaving out one-time gains and losses such as a gain on debt' : ''}. The price over it (the P/E) is how many years of today's profit the price pays for.` },
      { label: 'Earnings yield', value: pct(now.earningsYield),
        info: 'What each dollar of price earns in a year: the P/E turned upside down. Compare it with a bond\'s interest rate; a stock earning less than a safe bond needs strong growth to be worth it.' },
      ...(now.ownerEarningsYield !== null ? [{ label: 'Owner earnings yield', value: pct(now.ownerEarningsYield),
        info: 'Like the earnings yield, but with owner earnings: income plus depreciation, less what the company spends to maintain its buildings and equipment (estimated; spending to grow is left in), plus or minus working capital. Buffett\'s measure of the cash a business really produces for its owners.' }] : []),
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
      ? `From ${FIGURE_SOURCES[f.source]}: the last ${f.years.length} fiscal years, in ${c}. ${now.epsWithoutOneTimeItems ? `Earnings per share leave out one-time items${f.source === 'yahoo' ? '' : ', as Yahoo Finance counts them'}. ` : ''}${shareCountNote(f.currentSource, now.shares, now.sharesPerReceipt)}`
      : `From ${FIGURE_SOURCES[f.source]}, current figures in ${c}.` }))
}

const UNKNOWN: Record<NonNullable<CheckTest['reason']>, string> = {
  bond: 'Treasury yield not known yet',
  financial: 'Not for banks and insurers',
  figures: 'Not enough figures',
  value: 'Set your value to test it'
}

// The figure a test used, or why it is unknown.
export function checkFigure(test: CheckTest): string {
  if (test.owing) return 'Equity below zero'
  const value = test.value ?? null
  if (value === null) return UNKNOWN[test.reason ?? 'figures']
  switch (test.key) {
    case 'earningsYield':
    case 'ownerEarningsYield': return test.against === null || test.against === undefined ? percent(value) : `${percent(value)} vs ${percent(test.against)}`
    // The cover only matters between 0.5 and 1.5.
    case 'debt': return value < 0.5 || value > 1.5 ? times(value) : test.cover === null || test.cover === undefined ? `${times(value)}, interest cover unknown` : `${times(value)}, interest covered ${test.cover.toFixed(1)}x`
    case 'returnOnEquity':
    case 'returnOnCapital': return test.years ? `lowest ${percent(value)}, average ${percent(test.average ?? null)}` : `${percent(value)} today`
    case 'profitable': return `${value} of ${test.years} years`
    case 'belowValue': return value > 0 ? `${percent(value)} below` : `${percent(-value)} above`
  }
}

const STAGE_RESULT = (passed: boolean | null): string => (passed === true ? 'passes' : passed === false ? 'does not pass' : 'unknown')

// The guide's funnel on the business: its two stages in order, the business
// then its price, each test with whether it passed (a filled mark), failed
// (an empty one) or is unknown (a dash), and the figure it used. Facts, not
// a verdict: no colour for good or bad.
function checklistBlock(view: OwnerView): HTMLElement | string {
  const list = view.checklist
  if (!list) return ''
  const word = (passed: boolean | null): string => (passed === true ? 'Passed' : passed === false ? 'Failed' : 'Unknown')
  const mark = (passed: boolean | null): string => (passed === true ? 'pass' : passed === false ? 'fail' : 'unknown')
  const row = (test: CheckTest): HTMLElement => el('li', { class: `check-row check-row--${mark(test.passed)}` },
    el('span', { class: 'check-mark', 'aria-hidden': 'true' }),
    el('span', { class: 'check-test' }, el('span', { class: 'visually-hidden', text: `${word(test.passed)}: ` }), CHECK_LABELS[test.key]),
    el('span', { class: 'check-figure', text: checkFigure(test) }))
  return el('div', { class: 'owner-checklist' },
    el('h3', { class: 'owner-label', text: `Checklist: ${funnelText(list)}` }),
    ...list.stages.map((stage) => el('div', { class: 'check-group' },
      el('h4', { class: 'check-group-name', text: `${STAGE_NAMES[stage.key]}: ${STAGE_RESULT(stage.passed)}` }),
      el('ul', {}, ...stage.tests.map(row)))),
    el('p', { class: 'field-hint', text: `A stage passes only when every test in it passes, as your guide's funnel does. ${view.bondYield ? `Against the 10-year Treasury yield of ${percent(view.bondYield.value)} on ${shortDate(view.bondYield.date)}. ` : ''}The yearly tests use the fiscal years below, without one-time items. No test can tell whether an advantage will last: that is for why you own it.` }))
}

function shareCountNote(source: FigureSource, shares: number | null, perReceipt: number | null): string {
  if (shares === null) return 'No share count is known, so per-share figures are left out.'
  if (perReceipt !== null) return `Per-share figures are per receipt: Yahoo Finance's count of the company's shares, ${perReceipt >= 1 ? `${perReceipt} to a receipt` : `${Math.round(1 / perReceipt)} receipts to a share`}.`
  if (source === 'tmx') return 'Per-share figures use TMX Money\'s share count.'
  return `Per-share figures use the share count implied by ${FIGURE_SOURCES[source]}'s market value today.`
}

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
function estimateBlock(asset: Asset, view: OwnerView, edit: (focus: Focus) => void): HTMLElement {
  const label = el('h3', { class: 'owner-label', text: `Your value per share, ${asset.currency}` })
  if (asset.valueEstimate === null) {
    const set = el('button', { type: 'button', class: 'button button--small', text: 'Set your value' })
    set.addEventListener('click', () => edit('value'))
    return el('div', { class: 'owner-note' }, label,
      el('p', { class: 'field-hint', text: 'Your own estimate of what one share is worth, to set the price against. Wealthai never makes one.' }),
      el('div', { class: 'row' }, set))
  }
  const margin = view.marginOfSafety
  return el('div', { class: 'owner-note' }, label,
    el('p', { class: 'owner-value' }, money(asset.valueEstimate, asset.currency, { isPrice: true })),
    el('p', { class: `field-hint${margin !== null && margin >= 0 ? ' margin-below' : ''}`, text: [
      margin === null ? '' : `The price is ${percent(Math.abs(margin))} ${margin >= 0 ? 'below' : 'above'} it. `,
      asset.valueEstimateDate ? `Set ${shortDate(asset.valueEstimateDate)}.` : ''
    ].join('').trim() }))
}

// Held, the reason is why you own it and what would make you sell; watched
// only, it is the case for buying, written before you buy. The Adviser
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
      el('div', { class: 'row' }, write))
  }
  const test = el('button', { type: 'button', class: 'button button--small', text: 'Test it with the Adviser' })
  test.addEventListener('click', () => openAdviser({ focus: { kind: 'asset', id: asset.id }, thesis: true }))
  return el('div', { class: 'owner-note' }, label,
    el('p', { class: 'owner-thesis', text: thesis }),
    adviser && asset.kind === 'stock' ? el('div', { class: 'row' }, test) : '')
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
  const edit = (focus: Focus): void => openOwnerSheet(asset, held, focus, onSaved)
  const head = reasons.querySelector('.panel-head')!
  getOwnerView(asset.id).then((view) => {
    // Once either is written, the pencil changes both.
    if (asset.thesis?.trim() || asset.valueEstimate !== null) {
      const pencil = iconButton('edit', held ? 'Edit why you own it' : 'Edit why you would buy it')
      pencil.addEventListener('click', () => edit('thesis'))
      head.append(pencil)
    }
    notes.replaceChildren(thesisBlock(asset, edit, options.adviser === true, held), estimateBlock(asset, view, edit))
    figures.replaceChildren(view.figures ? figuresBlock(view) : el('p', { class: 'muted', text: 'Business figures are not available for this listing yet: they come from Nasdaq (US listings) and TMX (Toronto), refreshed monthly.' }))
  }, (error) => notes.replaceChildren(el('p', { class: 'field-error', text: errorText(error) })))
  return { reasons, business }
}
