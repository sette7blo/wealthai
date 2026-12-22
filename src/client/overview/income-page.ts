// Income: the dividends to record, when any; then the year's cash in one
// panel: the figure, a bar per month and each month's payments, coming or
// received; then each paying holding's yield. Or, switched to Results, the
// coming earnings dates. instruction.md 10.8.
import type { PageContext } from '../app/pages.js'
import { accountSelector, scopedAccount } from '../shared/account-scope.js'
import { el } from '../shared/dom.js'
import { amount, infoButton, pct } from '../shared/figures.js'
import { ApiError } from '../shared/http.js'
import { money, percent } from '../shared/money.js'
import { pageHeading } from '../shared/page-chrome.js'
import { loadingRegion, pageEmpty, pageError, skeleton } from '../shared/page-states.js'
import { getDividendSuggestions, getIncomeCalendar, getIncomeResults, getIncomeSummary, type CalendarEntry, type IncomeHolding, type IncomeSummary } from '../shared/income-api.js'
import { listAccounts } from '../shared/wealth-api.js'
import { toRecordPanel } from './dividends-to-record.js'
import { cashEntries, monthBars, monthCash, monthKeys, monthName, type Span } from './income-months.js'
import { resultsPanel } from './income-results.js'

const SPANS: Array<[Span, string]> = [['upcoming', 'Coming'], ['past', 'Received']]
type IncomeView = 'dividends' | 'results'
const VIEWS: Array<[IncomeView, string]> = [['dividends', 'Dividends'], ['results', 'Results']]
const FREQUENCY: Record<number, string> = { 1: 'Yearly', 2: 'Twice a year', 4: 'Quarterly', 12: 'Monthly' }
const HOLDINGS_INFO = 'Yield is the last 12 months of dividends per unit over today\'s price; on cost, over your average price. Per year is the usual payment times the units held now, at today\'s rates. A company pays from what it earns; a fund can pay out more than it earns, and then its price falls: its page compares the two.'

const day = (date: string): string => new Date(`${date}T12:00:00Z`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' })

// What companies and what funds pay, when both do: a company pays from what it
// earns, a fund pays out whatever it chose to.
export function partsText(companies: number | null, funds: number | null, currency: string): string {
  return companies && funds ? `${money(companies, currency)} from companies, ${money(funds, currency)} from funds` : ''
}

function holdingsPanel(summary: IncomeSummary): HTMLElement {
  const c = summary.currency
  const mixed = summary.holdings.some((row) => row.fund) && summary.holdings.some((row) => !row.fund)
  const line = (row: IncomeHolding): HTMLElement => el('tr', {},
    el('th', { scope: 'row' }, el('a', { href: `/assets/${row.assetId}`, class: 'asset-cell' }, el('strong', { text: row.symbol }), el('small', { text: row.perYear ? FREQUENCY[row.perYear] : 'Stopped paying' }),
      row.payout?.passed === false ? el('small', { text: `Price ${percent(row.payout.priceChange ?? 0, { signed: true })} while it paid` }) : '')),
    el('td', {}, pct(row.yield)),
    el('td', { class: 'col-wide' }, pct(row.yieldOnCost)),
    el('td', {}, amount(row.forwardBase, c)))
  const group = (name: string, total: number | null, rows: IncomeHolding[]): HTMLElement => el('tbody', {},
    el('tr', { class: 'income-group' }, el('th', { scope: 'rowgroup', text: name }), el('td'), el('td', { class: 'col-wide' }), el('td', {}, amount(total, c))),
    ...rows.map(line))
  return el('section', { class: 'panel income-holdings' },
    el('div', { class: 'panel-head' }, el('h2', { text: 'By holding' }), infoButton('By holding', HOLDINGS_INFO)),
    el('table', { class: 'data-table income-table' },
      el('thead', {}, el('tr', {},
        el('th', { scope: 'col', text: 'Holding' }),
        el('th', { scope: 'col', text: 'Yield' }),
        el('th', { scope: 'col', class: 'col-wide', text: 'On cost' }),
        el('th', { scope: 'col', text: 'Per year' }))),
      ...(mixed
        ? [group('Companies', summary.companies.forwardBase, summary.holdings.filter((row) => !row.fund)), group('Funds', summary.funds.forwardBase, summary.holdings.filter((row) => row.fund))]
        : [el('tbody', {}, ...summary.holdings.map(line))]),
      el('tfoot', {}, el('tr', {},
        el('th', { scope: 'row', text: 'Total' }),
        el('td', {}, pct(summary.yield)),
        el('td', { class: 'col-wide' }),
        el('td', {}, amount(summary.forwardBase, c))))))
}

function paymentRow(entry: CalendarEntry): HTMLElement {
  const note = entry.type === 'received'
    ? 'Received'
    : entry.type === 'ex'
      ? `Ex-dividend date${entry.estimated ? ', estimated' : ', pay date to come'}`
      : `Ex-dividend ${day(entry.exDate ?? entry.date)}${entry.estimated ? ', estimated' : ''}`
  return el('li', { class: 'calendar-row' },
    el('span', { class: 'calendar-date num', text: day(entry.date) }),
    el('span', { class: 'asset-cell' },
      el('a', { href: `/assets/${entry.assetId}`, text: entry.symbol ?? 'Asset' }),
      el('small', { text: note })),
    el('span', { class: 'num calendar-amount', text: money(entry.amount ?? null, entry.currency ?? '') }))
}

// Each month with payments, its total and its rows; newest first for the past.
function monthList(cash: CalendarEntry[], currency: string): HTMLElement[] {
  const months = new Map<string, CalendarEntry[]>()
  for (const entry of cash) {
    const key = entry.date.slice(0, 7)
    if (!months.has(key)) months.set(key, [])
    months.get(key)!.push(entry)
  }
  return [...months].map(([key, entries]) => {
    const known = entries.every((entry) => entry.amountBase !== null && entry.amountBase !== undefined)
    const total = known ? entries.reduce((sum, entry) => sum + (entry.amountBase ?? 0), 0) : null
    return el('section', { class: 'calendar-month', id: `month-${key}` },
      el('div', { class: 'calendar-month-head' }, el('h3', { text: monthName(key) }), el('span', { class: 'num', text: money(total, currency) })),
      el('ul', { class: 'calendar-rows' }, ...entries.map(paymentRow)))
  })
}

export function renderIncome(main: HTMLElement, context: PageContext): void {
  const state = {
    account: scopedAccount(context),
    span: (context.query.get('span') === 'past' ? 'past' : 'upcoming') as Span,
    view: (context.query.get('view') === 'results' ? 'results' : 'dividends') as IncomeView
  }
  const body = el('div', { class: 'income' }, loadingRegion('Loading income', 'income', skeleton({ height: 260 }), skeleton({ height: 320 })))
  main.append(pageHeading(context, { title: 'Income' }), body)

  const url = (): string => {
    const params = new URLSearchParams()
    if (state.account) params.set('account', String(state.account))
    if (state.view === 'results') params.set('view', 'results')
    else if (state.span !== 'upcoming') params.set('span', state.span)
    const text = params.toString()
    return text ? `/income?${text}` : '/income'
  }

  const spanSwitch = (): HTMLElement => el('div', { class: 'segmented', role: 'group', 'aria-label': 'Payments' }, ...SPANS.map(([key, label]) => {
    const button = el('button', { type: 'button', 'aria-pressed': String(key === state.span), text: label })
    button.addEventListener('click', () => {
      if (key === state.span) return
      state.span = key
      context.navigate(url(), { replace: true })
    })
    return button
  }))

  const viewSwitch = (): HTMLElement => el('div', { class: 'segmented income-view', role: 'group', 'aria-label': 'Show' }, ...VIEWS.map(([key, label]) => {
    const button = el('button', { type: 'button', 'aria-pressed': String(key === state.view), text: label })
    button.addEventListener('click', () => {
      if (key === state.view) return
      state.view = key
      context.navigate(url(), { replace: true })
    })
    return button
  }))

  const selectorFor = (accounts: Awaited<ReturnType<typeof listAccounts>>): HTMLElement | '' => accountSelector(accounts, state.account, (id) => {
    state.account = id
    context.navigate(url(), { replace: true })
  }) ?? ''

  const loadResults = (): void => {
    Promise.all([getIncomeResults(state.account), listAccounts()]).then(([results, accounts]) => {
      body.replaceChildren(el('div', { class: 'income-top' }, selectorFor(accounts), viewSwitch()), resultsPanel(results))
    }, (error) => body.replaceChildren(pageError(error instanceof ApiError ? error.message : 'Results could not be loaded.', loadResults)))
  }

  const load = (): void => {
    if (state.view === 'results') return loadResults()
    const today = new Date().toISOString().slice(0, 10)
    const keys = monthKeys(state.span, today)
    const from = `${keys[0]}-01`
    const [lastYear, lastMonth] = keys[11].split('-').map(Number)
    const end = new Date(Date.UTC(lastYear, lastMonth, 0)).toISOString().slice(0, 10)
    // Past the last month too, so a payment just after it is not taken for one
    // without a pay date.
    const range = state.span === 'past' ? { from, to: today } : { from, to: new Date(Date.UTC(lastYear, lastMonth, 60)).toISOString().slice(0, 10) }
    Promise.all([getIncomeSummary(state.account), getIncomeCalendar({ ...range, account: state.account }), listAccounts(), getDividendSuggestions(state.account)]).then(([summary, calendar, accounts, suggestions]) => {
      const selector = el('div', { class: 'income-top' }, selectorFor(accounts), viewSwitch())
      const cash = cashEntries(calendar.entries, today).filter((entry) => entry.date >= from && entry.date <= end)
      if (state.span === 'past') cash.reverse()
      if (!summary.holdings.length && !cash.length && !suggestions.length && !(summary.receivedBase ?? 0)) {
        body.replaceChildren(selector, pageEmpty({ title: 'Nothing pays dividends yet', description: 'When you hold a stock or fund that pays, its payments, yield and dates show here.' }))
        return
      }
      const c = calendar.currency
      const reduce = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      const pick = (key: string): void => document.getElementById(`month-${key}`)?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
      const coming = state.span === 'upcoming'
      const figure = coming ? summary.forwardBase : summary.receivedBase
      const caption = coming
        ? `expected in the next 12 months${summary.yield === null ? '' : `, a ${percent(summary.yield)} yield at today's prices`}`
        : 'received in the past 12 months'
      const apart = partsText(coming ? summary.companies.forwardBase : summary.companies.receivedBase, coming ? summary.funds.forwardBase : summary.funds.receivedBase, c)
      const months = monthCash(cash, keys)
      body.replaceChildren(selector,
        toRecordPanel(context, suggestions, { accounts, baseCurrency: calendar.baseCurrency, onChange: load }),
        el('section', { class: 'panel income-year' },
          el('div', { class: 'income-year-head' },
            el('div', {},
              el('p', { class: 'income-year-figure num', text: money(figure, c) }),
              el('p', { class: 'income-year-caption', text: caption }),
              apart ? el('p', { class: 'income-year-caption', text: apart }) : ''),
            spanSwitch()),
          cash.length ? monthBars(months, c, pick) : '',
          ...(cash.length
            ? monthList(cash, c)
            : [el('p', { class: 'income-year-empty', text: coming ? 'No payments expected on what you hold.' : 'No dividends recorded in the past 12 months.' })])),
        summary.holdings.length ? holdingsPanel(summary) : '')
    }, (error) => body.replaceChildren(pageError(error instanceof ApiError ? error.message : 'Income could not be loaded.', load)))
  }
  load()
}
