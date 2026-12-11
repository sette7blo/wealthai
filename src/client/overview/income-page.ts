// Income: the dividends to record, each paying holding's yield and expected
// income, the cash by month, then the calendar by month: payments, or with
// ex-dates, earnings and the watchlist's dates too.
// instruction.md 10.8.
import type { PageContext } from '../app/pages.js'
import { accountSelector, scopedAccount } from '../shared/account-scope.js'
import { el } from '../shared/dom.js'
import { amount, pct } from '../shared/figures.js'
import { ApiError } from '../shared/http.js'
import { money, privacyOn, shortDate } from '../shared/money.js'
import { pageHeading } from '../shared/page-chrome.js'
import { loadingRegion, pageEmpty, pageError, skeleton } from '../shared/page-states.js'
import { choiceGroup } from '../shared/sheet.js'
import { getDividendSuggestions, getIncomeCalendar, getIncomeSummary, type CalendarEntry, type IncomeCalendar, type IncomeSummary } from '../shared/income-api.js'
import { listAccounts, type Account } from '../shared/wealth-api.js'
import { toRecordPanel } from './dividends-to-record.js'
import { cashEntries, monthCash, monthKeys, monthName, monthStrip, type Span } from './income-months.js'

type Show = 'payments' | 'all'
const SHOWS: Array<[Show, string]> = [['payments', 'Payments'], ['all', 'All dates']]
const SPANS: Array<[Span, string]> = [['upcoming', 'Upcoming'], ['past', 'Past year']]
const LABELS: Record<CalendarEntry['type'], string> = { ex: 'Ex-dividend', pay: 'Payment', earnings: 'Earnings', received: 'Received' }
const FREQUENCY: Record<number, string> = { 1: 'Yearly', 2: 'Twice a year', 4: 'Quarterly', 12: 'Monthly' }

const addDays = (date: string, days: number): string => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)

function holdingsTable(summary: IncomeSummary): HTMLElement {
  const c = summary.currency
  return el('div', { class: 'panel' },
    el('table', { class: 'data-table income-table' },
      el('thead', {}, el('tr', {},
        el('th', { scope: 'col', text: 'Holding' }),
        el('th', { scope: 'col', text: 'Yield' }),
        el('th', { scope: 'col', class: 'col-wide', text: 'On cost' }),
        el('th', { scope: 'col', text: 'Next 12 months' }),
        el('th', { scope: 'col', class: 'col-wide', text: 'Next payment' }))),
      el('tbody', {}, ...summary.holdings.map((row) => el('tr', {},
        el('th', { scope: 'row' }, el('a', { href: `/assets/${row.assetId}`, class: 'asset-cell' }, el('strong', { text: row.symbol }), el('small', { text: row.perYear ? FREQUENCY[row.perYear] : 'Stopped paying' }))),
        el('td', {}, pct(row.yield)),
        el('td', { class: 'col-wide' }, pct(row.yieldOnCost)),
        el('td', {}, amount(row.forwardBase, c)),
        el('td', { class: 'col-wide' }, row.next
          ? el('span', { class: 'asset-cell' }, el('span', { class: 'num', text: money(row.next.amount, row.currency) }), el('small', { text: `${shortDate(row.next.payDate ?? row.next.exDate)}${row.next.estimated ? ', estimated' : ''}` }))
          : el('span', { class: 'muted', text: 'None expected' }))))),
      el('tfoot', {}, el('tr', {},
        el('th', { scope: 'row', text: 'Total' }),
        el('td', {}, pct(summary.yield)),
        el('td', { class: 'col-wide' }),
        el('td', {}, amount(summary.forwardBase, c)),
        el('td', { class: 'col-wide' })))),
    el('p', { class: 'field-hint', text: `Yield is the last 12 months of dividends per unit over today's price; on cost, over your average price. The next 12 months are each holding's usual payment times the units held now, in ${c} at today's rates.` }))
}

const day = (date: string): string => new Date(`${date}T12:00:00Z`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' })

// paidOn: the pay date of the payment an ex-dividend date belongs to, when
// the calendar has it; the amount then shows once, on the payment.
// note: the line under the symbol, in place of the entry's type.
function entryRow(entry: CalendarEntry, paidOn?: string, note?: string): HTMLElement {
  const figure = entry.type === 'earnings' || entry.amount === undefined
    ? el('span', { class: 'muted', text: '' })
    : paidOn
      ? el('span', { class: 'asset-cell calendar-figure' }, el('small', { text: `paid ${day(paidOn)}` }))
    : entry.watched
      ? el('span', { class: 'asset-cell calendar-figure' }, el('small', { text: `${money(entry.perUnit ?? null, entry.currency ?? '', { isPrice: true })} per unit` }))
      : el('span', { class: 'asset-cell calendar-figure' },
      el('span', { class: 'num', text: money(entry.amount, entry.currency ?? '') }),
      entry.perUnit !== undefined ? el('small', { text: `${money(entry.perUnit, entry.currency ?? '', { isPrice: true })} per unit` }) : '')
  return el('li', { class: `calendar-row calendar-row--${entry.type}${entry.watched ? ' calendar-row--watched' : ''}` },
    el('span', { class: 'calendar-date num', text: day(entry.date) }),
    el('span', { class: 'asset-cell' },
      el('span', { class: 'watch-symbol' }, el('a', { href: `/assets/${entry.assetId}` }, el('strong', { text: entry.symbol ?? 'Asset' })), entry.watched ? el('span', { class: 'kind-badge', text: 'Watching' }) : ''),
      el('small', { text: note ?? `${LABELS[entry.type]}${entry.estimated ? ', estimated' : ''}` })),
    figure)
}

const monthId = (key: string): string => `month-${key}`

function monthCard(key: string, rows: HTMLElement[], heading: Node | string = ''): HTMLElement {
  return el('section', { class: 'panel calendar-month', id: monthId(key) },
    el('div', { class: 'calendar-month-head' }, el('h2', { text: monthName(key) }), heading),
    el('ul', { class: 'calendar-rows' }, ...rows))
}

function byMonth(entries: CalendarEntry[]): Map<string, CalendarEntry[]> {
  const months = new Map<string, CalendarEntry[]>()
  for (const entry of entries) {
    const key = entry.date.slice(0, 7)
    if (!months.has(key)) months.set(key, [])
    months.get(key)!.push(entry)
  }
  return months
}

function calendarList(data: IncomeCalendar): HTMLElement {
  const paid = new Map(data.entries.filter((entry) => entry.type === 'pay' && entry.exDate).map((entry) => [`${entry.assetId}|${entry.exDate}`, entry.date]))
  return el('div', { class: 'calendar' }, ...[...byMonth(data.entries)].map(([key, entries]) =>
    monthCard(key, entries.map((entry) => entryRow(entry, entry.type === 'ex' ? paid.get(`${entry.assetId}|${entry.date}`) : undefined)))))
}

// One row per payment: recorded, or to come with its ex-date; each month
// with its total.
function paymentsList(cash: CalendarEntry[], currency: string): HTMLElement {
  const note = (entry: CalendarEntry): string => entry.type === 'received'
    ? 'Received'
    : `${entry.estimated ? 'Estimated, ex' : 'Ex'}-dividend ${entry.exDate ? day(entry.exDate) : ''}`.trim()
  return el('div', { class: 'calendar' }, ...[...byMonth(cash)].map(([key, entries]) => {
    const known = entries.every((entry) => entry.amountBase !== null && entry.amountBase !== undefined)
    const total = known ? entries.reduce((sum, entry) => sum + (entry.amountBase ?? 0), 0) : null
    return monthCard(key, entries.map((entry) => entryRow(entry, undefined, note(entry))), el('span', { class: 'num calendar-month-total', text: money(total, currency) }))
  }))
}

export function renderIncome(main: HTMLElement, context: PageContext): void {
  const state = {
    account: scopedAccount(context),
    span: (context.query.get('span') === 'past' ? 'past' : 'upcoming') as Span,
    show: (context.query.get('show') === 'all' ? 'all' : 'payments') as Show
  }
  const body = el('div', { class: 'income' }, loadingRegion('Loading income', 'income', skeleton({ height: 160 }), skeleton({ height: 320 })))
  main.append(pageHeading(context, { title: 'Income', eyebrow: privacyOn() ? 'Amounts hidden' : 'Dividends and earnings' }), body)

  const url = (): string => {
    const params = new URLSearchParams()
    if (state.account) params.set('account', String(state.account))
    if (state.span !== 'upcoming') params.set('span', state.span)
    if (state.show !== 'payments') params.set('show', state.show)
    const text = params.toString()
    return text ? `/income?${text}` : '/income'
  }
  const filters = (accounts: Account[]): HTMLElement => {
    return el('div', { class: 'results-filters' },
      accountSelector(accounts, state.account, (id) => {
        state.account = id
        context.navigate(url(), { replace: true })
      }) ?? '',
      choiceGroup('Calendar', SPANS, state.span, (value) => {
        state.span = value as Span
        context.navigate(url(), { replace: true })
      }),
      choiceGroup('Show', SHOWS, state.show, (value) => {
        state.show = value as Show
        context.navigate(url(), { replace: true })
      }))
  }

  const load = (): void => {
    const today = new Date().toISOString().slice(0, 10)
    const range = state.span === 'past' ? { from: addDays(today, -365), to: today } : { from: addDays(today, -7), to: addDays(today, 365) }
    Promise.all([getIncomeSummary(state.account), getIncomeCalendar({ ...range, account: state.account }), listAccounts(), getDividendSuggestions(state.account)]).then(([summary, calendar, accounts, suggestions]) => {
      if (state.span === 'past') calendar.entries.reverse()
      const cash = cashEntries(calendar.entries, today)
      const months = monthCash(cash, monthKeys(state.span, today))
      const reduce = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      const pick = (key: string): void => document.getElementById(`month-${key}`)?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
      const list = state.show === 'all'
        ? (calendar.entries.length ? calendarList(calendar) : null)
        : (cash.length ? paymentsList(cash, calendar.currency) : null)
      const empty = state.span === 'past'
        ? pageEmpty({ compact: true, title: 'Nothing in the past year', description: state.show === 'all' ? 'Ex-dividend dates, payments and earnings dates of what you hold show here once prices are refreshed.' : 'Dividends you record show here. All dates also lists ex-dividend and earnings dates.' })
        : pageEmpty({ compact: true, title: 'Nothing coming up', description: state.show === 'all' ? 'Ex-dividend dates, payments and earnings dates of what you hold show here once prices are refreshed.' : 'No payments expected on what you hold. All dates also lists ex-dividend and earnings dates, and your watchlist\'s.' })
      body.replaceChildren(filters(accounts),
        toRecordPanel(context, suggestions, { accounts, baseCurrency: calendar.baseCurrency, onChange: load }),
        summary.holdings.length ? holdingsTable(summary) : '',
        months.some((month) => month.received + month.expected > 0) ? monthStrip(months, calendar.currency, state.span, pick) : '',
        list ?? empty)
    }, (error) => body.replaceChildren(pageError(error instanceof ApiError ? error.message : 'Income could not be loaded.', load)))
  }
  load()
}
