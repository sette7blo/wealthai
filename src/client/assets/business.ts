// The business on a stock's page: its tests, a few figures at today's price,
// and its fiscal years, the main rows first and all of them on request.
// instruction.md 9.10, 10.3.
import { el } from '../shared/dom.js'
import { amount, infoButton, pct } from '../shared/figures.js'
import { money, percent, shortDate } from '../shared/money.js'
import { FIGURE_SOURCES, type BusinessYear, type FigureSource, type MarginRange, type OwnerView, type RetainedEarnings } from '../shared/owner-api.js'
import type { Asset } from '../shared/wealth-api.js'
import { checkGroups } from './check-groups.js'
import { factList, type Fact } from './fact-list.js'

type Figures = NonNullable<OwnerView['figures']>
export type YearRow = [string, (year: BusinessYear) => string, string?]

const UNKNOWN = '—'
// Company figures are public: they stay visible in privacy mode. The table's
// heading names the currency, so that five years fit a phone.
const big = (value: number | null): string => (value === null ? UNKNOWN : new Intl.NumberFormat(undefined, { notation: 'compact', maximumSignificantDigits: 3 }).format(value))
const times = (value: number | null): string => (value === null || !Number.isFinite(value) ? '—' : `${value.toFixed(2)}x`)

// Every row, in the table's order, by what it says about the business.
export function yearGroups(years: BusinessYear[]): Array<[string, YearRow[]]> {
  const has = (key: 'normalizedIncome' | 'leasePayments'): boolean => years.some((year) => year[key] !== null)
  const oneTime = has('normalizedIncome') ? ' before one-time items' : ''
  const when = (shown: boolean, row: YearRow): YearRow[] => (shown ? [row] : [])
  return [
    ['Earnings', [
      ['Revenue', (y) => big(y.revenue)],
      ['Net income', (y) => big(y.netIncome)],
      ...when(has('normalizedIncome'), ['Before one-time items', (y) => big(y.normalizedIncome), 'Net income without one-time gains and losses, such as a gain on debt or a write-off'])
    ]],
    ['Owner earnings', [
      ['Owner earnings, estimated', (y) => big(y.ownerEarnings), 'Buffett\'s, as your guide writes it: income before one-time items, plus depreciation, less the capital spending estimated to maintain the business (not to grow it), plus or minus the change in working capital, less lease payments where rent is not already a cost. Shares paid to staff stay a cost'],
      ['Depreciation', (y) => big(y.depreciation), 'Depreciation and amortization: charged against income without cash leaving that year'],
      ['Working capital', (y) => big(y.workingCapitalChange), 'Cash freed from (above zero) or tied up in (below zero) stock, unpaid customer bills and supplier bills over the year'],
      ...when(has('leasePayments'), ['Lease payments, estimated', (y) => big(y.leasePayments), 'Lease principal paid, taken off owner earnings: this company reports under IFRS (outside the United States), where rent is not a cost in income. Estimated as the lease principal due within a year at the year\'s start']),
      ['Capital spending', (y) => big(y.capitalExpenditures), 'Spent on buildings and equipment, to maintain the business and to grow it'],
      ['To maintain it, estimated', (y) => big(y.maintenanceSpending), 'Capital spending less the estimated spending to grow: the plant and equipment each dollar of sales needs, on average over these years, times the year\'s growth in sales. Never less than depreciation. Unknown for the oldest year shown, which has no year before.']
    ]],
    ['Returns and margins', [
      ['Return on equity', (y) => percent(y.returnOnEquity), `Net income${oneTime} over the owners' equity`],
      ['Return on invested capital', (y) => percent(y.returnOnCapital), 'Operating earnings less tax over debt plus equity: what all the money in the business earns, so a return on equity built on debt or on buybacks shows here'],
      ['Gross margin', (y) => percent(y.grossMargin), 'Gross profit over revenue. Your guide looks for 40% or more year after year, with high-volume retail as the exception; compare with close rivals'],
      ['Net margin', (y) => percent(y.netMargin), `Net income${oneTime} over revenue. Your guide looks for 15% or more year after year, lower in high-volume retail`]
    ]],
    ['Debt', [
      ['Debt to equity', (y) => times(y.debtToEquity)],
      ['Interest cover', (y) => times(y.interestCover), 'Operating earnings over interest: how many times the business earns what it pays on its debt']
    ]],
    ['Shareholders', [
      ['Bought back', (y) => big(y.boughtBack), 'Shares bought back less shares issued; below zero, more issued'],
      ['Dividends paid', (y) => big(y.dividendsPaid), 'Paid to shareholders in the year; the rest of the earnings was kept'],
      ['Shares at year end', (y) => big(y.sharesOutstanding), 'Common shares outstanding at the end of the fiscal year']
    ]]
  ]
}

// The rows shown first. A bank's or insurer's debt, margins and revenue say
// little beside another business's; what it paid out and bought back do.
const MAIN = ['Revenue', 'Net income', 'Before one-time items', 'Owner earnings, estimated', 'Return on equity', 'Net margin', 'Debt to equity']
const MAIN_FINANCIAL = ['Net income', 'Before one-time items', 'Return on equity', 'Bought back', 'Dividends paid', 'Shares at year end']

// Without the rows that have no figure in any year.
export function mainRows(groups: Array<[string, YearRow[]]>, years: BusinessYear[], financial: boolean): YearRow[] {
  const shown = financial ? MAIN_FINANCIAL : MAIN
  return groups.flatMap(([, rows]) => rows).filter(([label, value]) => shown.includes(label) && years.some((year) => value(year) !== UNKNOWN))
}

const RETAINED_UNKNOWN: Record<NonNullable<RetainedEarnings['reason']>, string> = {
  years: 'needs three years with earnings, dividends and shares',
  loss: 'unknown: a loss in the first year',
  kept: 'unknown: nothing was kept'
}


// The years from the market data; the report's are named under the table.
function fetchedYears(count: number, source: FigureSource, currency: string): string {
  if (count <= 0 || source === 'report') return `Fiscal years from the company's report, in ${currency}.`
  return `From ${FIGURE_SOURCES[source]}: ${count === 1 ? 'the last fiscal year' : `the last ${count} fiscal years`}, in ${currency}.`
}


function shareCountNote(source: FigureSource, shares: number | null, perReceipt: number | null): string {
  if (shares === null) return 'No share count is known, so per-share figures are left out.'
  if (perReceipt !== null) return `Per-share figures are per receipt: Yahoo Finance's count of the company's shares, ${perReceipt >= 1 ? `${perReceipt} to a receipt` : `${Math.round(1 / perReceipt)} receipts to a share`}.`
  if (source === 'tmx') return 'Per-share figures use TMX Money\'s share count.'
  return `Per-share figures use the share count implied by ${FIGURE_SOURCES[source]}'s market value today.`
}


// The table: the main rows, or every row under its group's name. reportYears:
// the fiscal years read from the company's report, marked.
function yearsTable(f: Figures, all: boolean, financial: boolean): HTMLElement {
  const groups = yearGroups(f.years)
  const line = ([label, value, hint]: YearRow): HTMLElement => el('tr', {},
    el('th', { scope: 'row', text: label, title: hint ?? null }),
    ...f.years.map((year) => el('td', { class: 'num', text: value(year) })))
  return el('div', { class: 'owner-scroll' }, el('table', { class: `data-table owner-years${f.years.length > 4 ? ' owner-years--many' : ''}` },
    el('thead', {}, el('tr', {}, el('th', { scope: 'col', text: 'Fiscal year' }), ...f.years.map((year) => f.reportYears.includes(year.periodEnd)
      ? el('th', { scope: 'col', class: 'owner-year--report', title: 'Read from the company\'s report' }, year.periodEnd.slice(0, 4), el('span', { class: 'owner-year-source', text: 'report' }))
      : el('th', { scope: 'col', text: year.periodEnd.slice(0, 4) })))),
    ...(all
      ? groups.map(([name, rows]) => el('tbody', {}, el('tr', { class: 'owner-years-group' }, el('th', { scope: 'rowgroup', colspan: f.years.length + 1, text: name })), ...rows.map(line)))
      : [el('tbody', {}, ...mainRows(groups, f.years, financial).map(line))])))
}

const INFO = {
  earningsYield: 'What each dollar of price earns in a year: the P/E turned upside down. Compare it with a bond\'s interest rate; a stock earning less than a safe bond needs strong growth to be worth it.',
  ownerEarningsYield: 'Like the earnings yield, but with owner earnings: income plus depreciation, less what the company spends to maintain its buildings and equipment (estimated; spending to grow is left in), plus or minus working capital. Buffett\'s measure of the cash a business really produces for its owners.',
  retained: 'How much yearly earnings per share grew for each dollar per share the company kept instead of paying out, over the years shown. Read it like return on equity: 15% means each dollar kept added 15 cents of yearly earnings. Your guide\'s test of retained earnings needs ten years; over four to six this is a figure to weigh, not a test.'
}

// At today's price: a few figures side by side, only those known. The yields
// are in the price tests, and with every figure under the years.
function todayFigures(view: OwnerView): Fact[] {
  const f = view.figures!
  const now = f.current
  const kept = f.retainedEarnings
  const each = money(now.eps, f.currency, { isPrice: true })
  const eps = `The company's yearly profit divided by its shares${now.epsWithoutOneTimeItems ? ', leaving out one-time gains and losses such as a gain on debt' : ''}.`
  return [
    ...(now.priceEarnings
      ? [{ label: 'Price to earnings', value: now.priceEarnings.toFixed(1), sub: `earns ${each} a share`, info: `${eps} The price over it (the P/E) is how many years of today's profit the price pays for.` }]
      : now.eps !== null ? [{ label: 'Earnings per share', value: each, sub: now.epsWithoutOneTimeItems ? 'before one-time items' : null, info: eps }] : []),
    ...(now.priceToBook !== null ? [{ label: 'Price to book', value: times(now.priceToBook),
      info: 'The price over the accounting value of the owners\' equity per share. A high figure means the market values the business for its earnings more than its assets.' }] : []),
    ...(kept.value !== null ? [{ label: 'Return on earnings kept', value: percent(kept.value), sub: keptYears(f), info: INFO.retained }] : []),
    ...(view.lookThrough ? [{ label: 'Earnings you own', value: amount(view.lookThrough.earningsBase, view.currency), sub: 'a year, paid out or not',
      info: 'Your share of this company\'s yearly profit, whether it pays it to you or keeps it. What it keeps should grow the business, and your shares with it.' }] : []),
    // The years table has these each year; without it, today's.
    ...(f.years.length ? [] : [
      ...yields(f),
      { label: 'Return on equity', value: pct(now.returnOnEquity), sub: 'trailing',
        info: 'Profit over the owners\' money in the business (equity). A company that earns a high return year after year, without much debt, usually has a lasting advantage.' },
      { label: 'Debt to equity', value: times(now.debtToEquity),
        info: 'What the company owes for each dollar the owners have in it. Low debt lets a business ride out bad years; for banks and insurers, high figures are normal.' }])
  ]
}

const yields = (f: Figures): Fact[] => [
  { label: 'Earnings yield', value: pct(f.current.earningsYield), info: INFO.earningsYield },
  ...(f.current.ownerEarningsYield !== null ? [{ label: 'Owner earnings yield', value: pct(f.current.ownerEarningsYield), info: INFO.ownerEarningsYield }] : [])
]

const keptYears = (f: Figures): string => `${f.retainedEarnings.from?.slice(0, 4)} to ${f.retainedEarnings.to?.slice(0, 4)}${f.retainedEarnings.noDividends ? ', no dividends paid' : ''}`

// With every figure: today's yields, and two over the years shown, never
// tested: what the earnings kept earned, and how steady the margins were
// (the guide's step 2).
function overTheYears(f: Figures): HTMLElement {
  const kept = f.retainedEarnings
  const range = (r: MarginRange | null): string => (r ? `${percent(r.low)} to ${percent(r.high)}` : UNKNOWN)
  return factList([
    ...yields(f),
    { label: 'Return on earnings kept', value: kept.value === null ? UNKNOWN : percent(kept.value),
      sub: kept.value === null ? RETAINED_UNKNOWN[kept.reason ?? 'years'] : keptYears(f), info: INFO.retained },
    { label: 'Margins, lowest to highest', value: `gross ${range(f.margins.gross)}`, sub: `net ${range(f.margins.net)}`,
      info: 'The lowest and highest gross and net margins over the years shown. Steady margins over many years say more than one high year; margins that swing widely point to a commodity business.' }
  ])
}

function yearsBlock(f: Figures, financial: boolean, addYear: HTMLElement | ''): HTMLElement {
  const block = el('div', { class: 'owner-block' })
  const draw = (all: boolean): HTMLElement => {
    const toggle = el('button', { type: 'button', class: 'button button--small', 'aria-expanded': String(all), text: all ? 'Show the main figures' : 'Show all figures' })
    toggle.addEventListener('click', () => draw(!all).focus())
    block.replaceChildren(
      el('div', { class: 'owner-block-head' }, el('h3', { class: 'owner-label', text: `Year by year, ${f.currency}` }), addYear),
      yearsTable(f, all, financial),
      all ? overTheYears(f) : '',
      el('div', { class: 'row' }, toggle))
    return toggle
  }
  draw(false)
  return block
}

// What the two stages rest on, behind the heading's "i".
export function testsInfo(bond: OwnerView['bondYield']): string {
  return `A stage passes only when every test in it passes, as your guide's funnel does. ${bond ? `Against the 10-year Treasury yield of ${percent(bond.value)} on ${shortDate(bond.date)}. ` : ''}The yearly tests use the fiscal years below, without one-time items. No test can tell whether an advantage will last: that is for why you own it.`
}

// addYear: the button that reads a fiscal year from a report, with Omaha on.
export function businessFigures(asset: Asset, view: OwnerView, addYear: HTMLElement | ''): HTMLElement {
  const f = view.figures
  if (!f) {
    return el('div', { class: 'owner-figures' },
      el('p', { class: 'muted', text: 'Business figures are not available for this listing yet: they come from Nasdaq (US listings) and TMX (Toronto), refreshed monthly.' }),
      addYear ? el('div', { class: 'row' }, addYear) : '')
  }
  const now = f.current
  const today = todayFigures(view)
  const source = f.years.length ? fetchedYears(f.years.length - f.reportYears.length, f.source, f.currency) : `From ${FIGURE_SOURCES[f.source]}, current figures in ${f.currency}.`
  const more = [
    now.epsWithoutOneTimeItems ? `Earnings per share leave out one-time items${f.source === 'yahoo' ? '' : ', as Yahoo Finance counts them'}.` : '',
    shareCountNote(f.currentSource, now.shares, now.sharesPerReceipt)
  ].filter(Boolean).join(' ')
  return el('div', { class: 'owner-figures' },
    view.checklist ? el('div', { class: 'owner-stages' }, ...checkGroups(view.checklist, { heading: true })) : '',
    today.length ? el('dl', { class: 'figure-strip' }, ...today.map((fact) => el('div', {},
      el('dt', {}, fact.label, fact.info ? infoButton(fact.label, fact.info) : ''),
      el('dd', {}, typeof fact.value === 'string' ? el('span', { class: 'num', text: fact.value }) : fact.value, fact.sub ? el('small', { text: fact.sub }) : '')))) : '',
    f.years.length ? yearsBlock(f, asset.sector === 'Financials', addYear) : addYear ? el('div', { class: 'row' }, addYear) : '',
    el('p', { class: 'field-hint owner-source' }, source, infoButton('these figures', more)))
}
