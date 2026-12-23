// The owner's sections of an asset's page: why you own it with your own
// value and its margin of safety, then for a stock the business over the
// years, its figures per share today and the earnings you own. Facts and
// your notes; no score. instruction.md 10.3.
import { el } from '../shared/dom.js'
import { amount, pct } from '../shared/figures.js'
import { factList } from './fact-list.js'
import { money, percent, shortDate } from '../shared/money.js'
import { FIGURE_SOURCES, funnelText, getOwnerView, type BusinessYear, type FigureSource, type MarginRange, type OwnerView, type RetainedEarnings } from '../shared/owner-api.js'
import { openAdviser, REASON_EVENT } from '../shared/adviser-api.js'
import { getAsset, updateAsset, type Asset } from '../shared/wealth-api.js'
import { errorText, field } from './asset-sheets.js'
import { iconButton } from '../shared/page-chrome.js'
import { openSheet } from '../shared/sheet.js'
import { reviewNote, valueHistory } from './value-history.js'
import { fundCheckSection } from './fund-check.js'
import { checkGroups } from './check-groups.js'
import { reportReader, reportYearsNote } from './report-year.js'
import { keptReportsBlock } from './kept-reports.js'
import { findingsBlock } from './findings.js'

// Company figures are public: they stay visible in privacy mode.
const big = (value: number | null, currency: string): string => money(value, currency, { compact: true, isPrice: true })
const count = (value: number | null): string => (value === null ? '—' : new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 2 }).format(value))
const times = (value: number | null): string => (value === null || !Number.isFinite(value) ? '—' : `${value.toFixed(2)}x`)

// reportYears: the fiscal years read from the company's report, marked.
function yearsTable(years: BusinessYear[], currency: string, reportYears: string[] = []): HTMLElement {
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
    ['Bought back', (y) => big(y.boughtBack, currency), 'Shares bought back less shares issued; below zero, more issued'],
    ['Dividends paid', (y) => big(y.dividendsPaid, currency), 'Paid to shareholders in the year; the rest of the earnings was kept'],
    ['Shares at year end', (y) => count(y.sharesOutstanding), 'Common shares outstanding at the end of the fiscal year']
  ]
  return el('div', { class: 'owner-scroll' }, el('table', { class: 'data-table owner-years' },
    el('thead', {}, el('tr', {}, el('th', { scope: 'col', text: 'Fiscal year' }), ...years.map((year) => reportYears.includes(year.periodEnd)
      ? el('th', { scope: 'col', class: 'owner-year--report', title: 'Read from the company\'s report' }, year.periodEnd.slice(0, 4), el('span', { class: 'owner-year-source', text: 'report' }))
      : el('th', { scope: 'col', text: year.periodEnd.slice(0, 4) })))),
    el('tbody', {}, ...rows.map(([label, value, hint]) => el('tr', {},
      el('th', { scope: 'row', text: label, title: hint ?? null }),
      ...years.map((year) => el('td', { class: 'num', text: value(year) })))))))
}

function figuresBlock(view: OwnerView, reload: () => void): HTMLElement {
  const f = view.figures!
  const now = f.current
  const c = f.currency
  return el('div', { class: 'owner-figures' },
    checklistBlock(view),
    f.years.length ? yearsTable(f.years, c, f.reportYears) : '',
    f.years.length ? overTheYears(f) : '',
    reportYearsNote(view.asset.id, f.reportYears, reload),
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
      ? `${fetchedYears(f.years.length - f.reportYears.length, f.source, c)} ${now.epsWithoutOneTimeItems ? `Earnings per share leave out one-time items${f.source === 'yahoo' ? '' : ', as Yahoo Finance counts them'}. ` : ''}${shareCountNote(f.currentSource, now.shares, now.sharesPerReceipt)}`
      : `From ${FIGURE_SOURCES[f.source]}, current figures in ${c}.` }))
}

const RETAINED_UNKNOWN: Record<NonNullable<RetainedEarnings['reason']>, string> = {
  years: 'needs three years with earnings, dividends and shares',
  loss: 'unknown: a loss in the first year',
  kept: 'unknown: nothing was kept'
}

// Two figures over the years shown, never tested: what the earnings kept
// earned, and how steady the margins were (the guide's step 2).
export function overTheYears(f: Pick<NonNullable<OwnerView['figures']>, 'retainedEarnings' | 'margins'>): HTMLElement {
  const kept = f.retainedEarnings
  const range = (r: MarginRange | null): string => (r ? `${percent(r.low)} to ${percent(r.high)}` : '—')
  return factList([
    { label: 'Return on retained earnings', value: kept.value === null ? '—' : percent(kept.value),
      sub: kept.value === null ? RETAINED_UNKNOWN[kept.reason ?? 'years'] : `${kept.from?.slice(0, 4)} to ${kept.to?.slice(0, 4)}${kept.noDividends ? ', no dividends paid' : ''}`,
      info: 'How much yearly earnings per share grew for each dollar per share the company kept instead of paying out, over the years shown. Read it like return on equity: 15% means each dollar kept added 15 cents of yearly earnings. Your guide\'s test of retained earnings needs ten years; over four to six this is a figure to weigh, not a test.' },
    { label: 'Margins, lowest to highest', value: `gross ${range(f.margins.gross)}`, sub: `net ${range(f.margins.net)}`,
      info: 'The lowest and highest gross and net margins over the years shown. Steady margins over many years say more than one high year; margins that swing widely point to a commodity business.' }
  ])
}

// The years from the market data; the report's are named under the table.
function fetchedYears(count: number, source: FigureSource, currency: string): string {
  if (count <= 0 || source === 'report') return `Fiscal years from the company's report, in ${currency}.`
  return `From ${FIGURE_SOURCES[source]}: ${count === 1 ? 'the last fiscal year' : `the last ${count} fiscal years`}, in ${currency}.`
}

// The guide's funnel on the business: its two stages in order, the business
// then its price, each test marked like a school test (a green check, an X,
// or a dash when unknown) with the figure it used.
function checklistBlock(view: OwnerView): HTMLElement | string {
  const list = view.checklist
  if (!list) return ''
  return el('div', { class: 'owner-checklist' },
    el('h3', { class: 'owner-label', text: `Checklist: ${funnelText(list)}` }),
    ...checkGroups(list),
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

// Two sections from one owner view: why you own it (the reason written,
// then your value per share against the price) and the business's figures.
// A fund has its own check instead of the business; a coin has neither.
// adviser: Omaha is set up and on, so the thesis can be tested.
// held: units are held; otherwise the asset is a candidate (watched or sold).
export function ownerSections(asset: Asset, onSaved: (asset: Asset) => void, options: { adviser?: boolean, held?: boolean, onSetMer?: () => void } = {}): { reasons: HTMLElement, business: HTMLElement | '', editValue: () => void } {
  const held = options.held !== false
  const notes = el('div', { class: 'owner-notes' })
  const reasons = el('section', { class: 'panel owner' }, el('div', { class: 'panel-head' }, el('h2', { text: held ? 'Why you own it' : 'Why you would buy it' })), notes)
  const figures = el('div', { class: 'owner-body' })
  const business: HTMLElement | '' = asset.kind === 'etf' || asset.kind === 'fund' ? el('div', { class: 'owner-fund' }) : asset.kind === 'stock' ? el('section', { class: 'panel owner' }, el('div', { class: 'panel-head' }, el('h2', { text: 'The business' }), el('a', { class: 'button button--small', href: `/compare?assets=${asset.id}`, text: 'Compare' })), figures) : ''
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
    const reload = (): void => onSaved(asset)
    figures.replaceChildren(
      view.figures ? figuresBlock(view, reload) : el('p', { class: 'muted', text: 'Business figures are not available for this listing yet: they come from Nasdaq (US listings) and TMX (Toronto), refreshed monthly.' }),
      findingsBlock(asset.id),
      options.adviser ? reportReader(asset.id, reload) : '',
      keptReportsBlock(asset.id, { adviser: options.adviser === true, lastYear: view.figures?.years[0]?.periodEnd ?? null }))
  }, (error) => notes.replaceChildren(el('p', { class: 'field-error', text: errorText(error) })))
  return { reasons, business, editValue: () => edit('value') }
}
