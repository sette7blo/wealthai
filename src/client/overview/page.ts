// Overview: what the portfolio is worth, what it has made and how it is
// spread. instruction.md 10.1.
import type { PageContext } from '../app/pages.js'
import { accountSelector, scopedAccount } from '../shared/account-scope.js'
import { benchmarkName } from '../shared/benchmark-name.js'
import { el } from '../shared/dom.js'
import { entryChecksNote } from '../shared/entry-checks.js'
import { infoButton, pct, warningsNote } from '../shared/figures.js'
import { ApiError } from '../shared/http.js'
import { listLetters } from '../shared/letters-api.js'
import { money, percent, shortDate, tone } from '../shared/money.js'
import { pageHeading } from '../shared/page-chrome.js'
import { loadingRegion, pageEmpty, pageError, skeleton } from '../shared/page-states.js'
import { getProfile, getSummary, getYears, listAccounts, type Account, type Summary, type Years } from '../shared/wealth-api.js'
import { businessesPanel } from './businesses.js'
import { incomePanel } from './income.js'
import { letterCover, letterPanel } from './letter.js'
import { momentsPanel } from './moments.js'
import { returnPanel } from './return-panel.js'
import { ownedPanel } from './owned.js'
import { valuePanel } from './value-chart.js'
import { yearsPanel } from './years.js'

// Each figure once, in a few plain lines: the value with the prices' date,
// the day's change (today-first layout only) and the total return. The yearly
// record since the start closes the card in the today-first layout; the long
// view has Year by year right below it.
const STALE_DAYS = 4

function pricesDate(asOf: string | null): HTMLElement {
  if (!asOf) return el('span', { class: 'overview-hero-date', text: 'no prices yet' })
  const date = new Date(`${asOf}T12:00:00Z`)
  const sameYear = date.getUTCFullYear() === new Date().getUTCFullYear()
  const text = date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }), timeZone: 'UTC' })
  const stale = (Date.now() - date.getTime()) / 86_400_000 > STALE_DAYS
  return el('span', { class: `overview-hero-date${stale ? ' overview-hero-date--stale' : ''}`, title: `Prices of ${shortDate(asOf)}`, text: stale ? `prices of ${text}` : text })
}

function hero(data: Summary, years: Years | null, accountName: string | null, longView: boolean): HTMLElement {
  const { summary, currency } = data
  const dayPct = summary.valueBase - summary.dayChangeBase > 0 ? summary.dayChangeBase / (summary.valueBase - summary.dayChangeBase) : null
  // Value less total return is the net money put in, the chart's net invested.
  const invested = summary.valueBase - summary.totalReturnBase
  const returnPct = invested > 0 ? summary.totalReturnBase / invested : null
  const line = (value: number, extra: string, label: string, info?: HTMLElement): HTMLElement =>
    el('p', { class: 'overview-hero-line' },
      el('span', { class: `num overview-hero-delta${tone(value) ? ` tone-${tone(value)}` : ''}` }, money(value, currency, { signed: true }), extra),
      el('span', { class: 'muted', text: label }), info ?? '')
  return el('section', { class: 'overview-hero', 'aria-label': accountName ? `${accountName} value` : 'Portfolio value' },
    el('div', { class: 'overview-hero-top' },
      el('span', { class: 'overview-hero-label', text: `${accountName ?? 'Total value'}, ${currency}` }),
      pricesDate(data.asOf)),
    el('strong', { class: 'overview-hero-value num', text: money(summary.valueBase, currency) }),
    longView ? '' : line(summary.dayChangeBase, dayPct === null ? '' : ` (${percent(dayPct, { signed: true })})`, 'today'),
    line(summary.totalReturnBase, returnPct === null ? '' : ` (${percent(returnPct, { signed: true })})`, 'total return',
      infoButton('Total return', 'Everything your investments have earned: unrealized plus realized gains plus income. Money you added or took out is not counted. The percentage is over the money you put in, net of what you took out.')),
    longView ? '' : record(years))
}

// "+14.4% a year since Apr 2019 · VFV.TO +15.1%", once there is a year.
function record(years: Years | null): HTMLElement | '' {
  const since = years?.since
  if (!years || !since?.annualised || since.portfolio === null) return ''
  const from = new Date(`${since.from}T00:00:00Z`).toLocaleDateString(undefined, { month: 'short', year: 'numeric', timeZone: 'UTC' })
  return el('p', { class: 'overview-hero-record' },
    el('span', {}, pct(since.portfolio, { signed: true, toned: true }), el('span', { class: 'muted', text: ` a year since ${from}` })),
    years.benchmark && since.benchmark !== null ? el('span', { class: 'overview-hero-bench' }, el('span', { class: 'muted', text: `${benchmarkName(years.benchmark)} ` }), pct(since.benchmark, { signed: true })) : '')
}


function emptyState(accounts: Account[]): HTMLElement {
  return accounts.length
    ? pageEmpty({ eyebrow: 'Almost there', title: 'Add your first trade', description: 'Record a buy, or import a CSV export from your broker. Prices are fetched on their own.', action: { label: 'Add a transaction', href: '/transactions?add=1' }, secondary: { label: 'Import a CSV', href: '/transactions/import' } })
    : pageEmpty({ eyebrow: 'Welcome', title: 'Start with an account', description: 'An account is a broker, an exchange or a wallet. Add one, then the trades you made in it.', action: { label: 'Add an account', href: '/accounts?add=1' } })
}

export function renderOverview(main: HTMLElement, context: PageContext): void {
  const body = el('div', { class: 'overview' }, loadingRegion('Loading the portfolio', 'overview', skeleton({ height: 120 }), skeleton({ height: 88 }), skeleton({ height: 260 })))
  main.append(pageHeading(context, { title: 'Overview' }), body)
  let account: number | null = scopedAccount(context)

  const load = (): void => {
    Promise.all([getSummary(account), listAccounts(), getProfile(), getYears(account).catch(() => null), listLetters().catch(() => null)]).then(([data, accounts, profile, yearData, letters]) => {
      const filter = accountSelector(accounts, account, (id) => {
        account = id
        context.navigate(id ? `/?account=${id}` : '/', { replace: true })
      }) ?? ''
      if (!data.holdings.length && !data.cash.length && data.summary.costBase === 0 && data.summary.realizedBase === 0) {
        // One empty account keeps the filter, to go back to the others.
        const name = account === null ? null : accounts.find((entry) => entry.id === account)?.name
        body.replaceChildren(...(name
          ? [filter, pageEmpty({ title: `Nothing in ${name} yet`, description: 'Trades and cash recorded in this account show here.', action: { label: 'Add a transaction', href: '/transactions?add=1' }, compact: true })]
          : [emptyState(accounts)]))
        return
      }
      const longView = profile.longView
      const value = valuePanel(account, { longView, accountName: account === null ? null : accounts.find((entry) => entry.id === account)?.name ?? null })
      const years = yearsPanel(yearData)
      // The letter and what is worth a look are on the whole portfolio. A letter
      // no longer new keeps its place by the years.
      const cover = account === null && letters ? letterCover(letters) : null
      const letter = cover ? letterPanel(cover) : ''
      body.replaceChildren(
        filter,
        warningsNote(data.warnings) ?? '',
        entryChecksNote(account),
        hero(data, yearData, account === null ? null : accounts.find((entry) => entry.id === account)?.name ?? 'Account value', longView),
        cover?.fresh ? letter : '',
        account === null ? momentsPanel({ adviser: context.capabilities.adviser && profile.adviser }) : '',
        // The long view: the record first, then the businesses, then results.
        ...(longView
          ? [years, cover?.fresh ? '' : letter, value, businessesPanel(account), incomePanel({ account }), returnPanel(data)]
          : [value, returnPanel(data), years, cover?.fresh ? '' : letter, businessesPanel(account), incomePanel({ account })]),
        ownedPanel(data))
    }, (error) => body.replaceChildren(pageError(error instanceof ApiError ? error.message : 'The portfolio could not be loaded.', load)))
  }
  load()
}
