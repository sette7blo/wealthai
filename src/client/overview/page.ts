// Overview: what the portfolio is worth, what it has made and how it is
// spread. instruction.md 10.1.
import type { PageContext } from '../app/pages.js'
import { assetMark } from '../shared/asset-mark.js'
import { allocationChart } from '../shared/charts.js'
import { el } from '../shared/dom.js'
import { amount, infoButton, pct, statTile, warningsNote } from '../shared/figures.js'
import { ApiError } from '../shared/http.js'
import { money, percent, privacyOn, shortDate, tone } from '../shared/money.js'
import { pageHeading } from '../shared/page-chrome.js'
import { loadingRegion, pageEmpty, pageError, skeleton } from '../shared/page-states.js'
import { choiceGroup } from '../shared/sheet.js'
import { getProfile, getSummary, getYears, listAccounts, type Account, type AllocationKey, type Summary, type Years } from '../shared/wealth-api.js'
import { incomePanel } from './income.js'
import { valuePanel } from './value-chart.js'
import { yearsPanel } from './years.js'

const ALLOCATIONS: Array<[AllocationKey, string]> = [['kind', 'Asset class'], ['account', 'Account'], ['currency', 'Currency'], ['country', 'Country'], ['sector', 'Sector']]
let lastAllocation: AllocationKey = 'kind'

// Each figure once: the value, the day's change (not in the long view), the
// total return, and the yearly return since the start next to the
// benchmark's, as a Berkshire letter opens.
function hero(data: Summary, years: Years | null, filtered: boolean, longView: boolean): HTMLElement {
  const { summary, currency } = data
  const dayPct = summary.valueBase - summary.dayChangeBase > 0 ? summary.dayChangeBase / (summary.valueBase - summary.dayChangeBase) : null
  const delta = (value: number, extra?: string): HTMLElement => {
    const kind = tone(value)
    return el('span', { class: `overview-delta${kind ? ` overview-delta--${kind}` : ''}` },
      el('span', { class: 'num', text: money(value, currency, { signed: true }) }),
      extra ? el('span', { class: 'num', text: extra }) : '')
  }
  return el('section', { class: 'overview-hero', 'aria-label': 'Portfolio value' },
    el('span', { class: 'overview-hero-label', text: `${filtered ? 'Account value' : 'Total value'}, ${currency}` }),
    el('strong', { class: 'overview-hero-value num', text: money(summary.valueBase, currency) }),
    el('div', { class: 'overview-hero-change' },
      longView ? '' : el('span', { class: 'overview-hero-pair' }, delta(summary.dayChangeBase, percent(dayPct, { signed: true })), el('span', { class: 'muted', text: 'today' })),
      el('span', { class: 'overview-hero-pair' }, delta(summary.totalReturnBase), el('span', { class: 'muted', text: 'total return' }),
        infoButton('Total return', 'Everything your investments have earned: unrealized plus realized gains plus income. Money you added or took out is not counted.')),
      el('span', { class: 'muted', text: data.asOf ? `prices of ${shortDate(data.asOf)}` : 'no prices yet' })),
    record(years))
}

// "+14.4% a year since Apr 2019 · VFV.TO +15.1%", once there is a year.
function record(years: Years | null): HTMLElement | '' {
  const since = years?.since
  if (!years || !since?.annualised || since.portfolio === null) return ''
  const from = new Date(`${since.from}T00:00:00Z`).toLocaleDateString(undefined, { month: 'short', year: 'numeric', timeZone: 'UTC' })
  return el('p', { class: 'overview-hero-record' },
    pct(since.portfolio, { signed: true, toned: true }), ` a year since ${from}`,
    ...(years.benchmark && since.benchmark !== null ? [el('span', { class: 'muted', text: ' · ' }), el('span', { class: 'overview-hero-bench' }, `${years.benchmark.symbol} `, pct(since.benchmark, { signed: true }))] : []))
}

function stats(data: Summary): HTMLElement {
  const { summary: s, currency: c } = data
  const income = s.dividendsBase + s.incomeBase
  return el('section', { class: 'overview-results', 'aria-label': 'Results' },
    el('div', { class: 'panel-head' }, el('h2', { text: 'Results' }), el('a', { class: 'button button--small button--quiet', href: '/results', text: 'By period' })),
    el('div', { class: 'stat-grid' },
    statTile('Invested', amount(s.costBase, c), 'cost of what you hold',
      'What you paid for the units you still hold, fees included, by each account\'s cost method. Units already sold leave it.'),
    statTile('Unrealized', amount(s.unrealizedBase, c, { signed: true, toned: true }), pct(s.unrealizedPct, { signed: true, toned: true }),
      'The gain or loss on what you hold now: today\'s value less what it cost. It becomes realized only when you sell.'),
    statTile('Realized', amount(s.realizedBase, c, { signed: true, toned: true }), 'from sales, after fees',
      'Gains and losses locked in by selling: the sale price less the cost of the units sold, after fees.'),
    statTile('Income', amount(income, c, { toned: true }), s.withheldBase > 0 ? `${money(s.withheldBase, c)} withheld` : 'after withholding tax',
      'Dividends and other income you recorded, after the tax withheld at the source.')),
    // Costs stay in view without a tile of their own.
    el('p', { class: 'overview-fees' }, 'After ', el('span', { class: 'num', text: money(s.feesBase, c) }), ' of trading and account fees',
      s.costBase > 0 ? `, ${percent(s.feesBase / s.costBase)} of what you hold cost` : '', '.'))
}

function allocationPanel(data: Summary): HTMLElement {
  const holder = el('div')
  const draw = (key: AllocationKey): void => {
    lastAllocation = key
    const slices = data.allocation[key]
    holder.replaceChildren(slices.length
      ? allocationChart(slices, data.currency, `Allocation by ${ALLOCATIONS.find(([k]) => k === key)?.[1].toLowerCase()}`)
      : el('p', { class: 'muted', text: 'Nothing valued yet.' }))
    if ((key === 'country' || key === 'sector') && slices.some((slice) => slice.key === '')) {
      holder.append(el('p', { class: 'field-hint', text: `Set ${key === 'country' ? 'a country' : 'a sector'} on each asset's page to fill this in.` }))
    }
  }
  draw(lastAllocation)
  return el('section', { class: 'panel overview-alloc' },
    el('div', { class: 'panel-head' }, el('h2', { text: 'Allocation' })),
    choiceGroup('Group by', ALLOCATIONS, lastAllocation, (value) => draw(value as AllocationKey)),
    holder)
}

function topHoldings(data: Summary): HTMLElement {
  const rows = data.holdings.map((holding) => el('li', {},
    el('a', { class: 'top-holding', href: `/assets/${holding.asset.id}` },
      el('span', { class: 'asset-line' }, assetMark(holding.asset, 'small'), el('span', { class: 'asset-cell' }, el('strong', { text: holding.asset.symbol }), el('small', { text: holding.asset.name }))),
      el('span', { class: 'top-holding-figures' },
        el('span', { class: 'num', text: money(holding.valueBase, data.currency) }),
        el('span', { class: 'cell-sub' }, pct(holding.costBase ? (holding.unrealizedBase ?? 0) / holding.costBase : null, { signed: true, toned: true }), ` · ${percent(holding.weight ?? null)}`)))))
  return el('section', { class: 'panel overview-top' },
    el('div', { class: 'panel-head' }, el('h2', { text: 'Largest holdings' }), el('a', { class: 'button button--small button--quiet', href: '/holdings', text: 'All holdings' })),
    el('ul', { class: 'top-holdings' }, ...rows))
}

function accountFilter(accounts: Account[], current: number | null, onChange: (id: number | null) => void): HTMLElement | null {
  const open = accounts.filter((account) => !account.archived)
  if (open.length < 2) return null
  return choiceGroup('Accounts', [['all', 'All accounts'], ...open.map((account): [string, string] => [String(account.id), account.name])], current ? String(current) : 'all',
    (value) => onChange(value === 'all' ? null : Number(value)))
}

function emptyState(accounts: Account[]): HTMLElement {
  return accounts.length
    ? pageEmpty({ eyebrow: 'Almost there', title: 'Add your first trade', description: 'Record a buy, or import a CSV export from your broker. Prices are fetched on their own.', action: { label: 'Add a transaction', href: '/transactions?add=1' }, secondary: { label: 'Import a CSV', href: '/transactions/import' } })
    : pageEmpty({ eyebrow: 'Welcome', title: 'Start with an account', description: 'An account is a broker, an exchange or a wallet. Add one, then the trades you made in it.', action: { label: 'Add an account', href: '/accounts?add=1' } })
}

export function renderOverview(main: HTMLElement, context: PageContext): void {
  const body = el('div', { class: 'overview' }, loadingRegion('Loading the portfolio', 'overview', skeleton({ height: 120 }), skeleton({ height: 88 }), skeleton({ height: 260 })))
  main.append(pageHeading(context, { title: 'Overview', eyebrow: privacyOn() ? 'Amounts hidden' : 'Portfolio' }), body)
  let account: number | null = Number(context.query.get('account')) || null

  const load = (): void => {
    Promise.all([getSummary(account), listAccounts(), getProfile(), getYears(account).catch(() => null)]).then(([data, accounts, profile, yearData]) => {
      if (!data.holdings.length && !data.cash.length && data.summary.costBase === 0 && data.summary.realizedBase === 0) {
        body.replaceChildren(emptyState(accounts))
        return
      }
      const longView = profile.longView
      const value = valuePanel(account, { longView })
      const years = yearsPanel(yearData)
      body.replaceChildren(
        accountFilter(accounts, account, (id) => {
          account = id
          context.navigate(id ? `/?account=${id}` : '/', { replace: true })
        }) ?? '',
        warningsNote(data.warnings) ?? '',
        hero(data, yearData, account !== null, longView),
        // The long view puts the years first.
        ...(longView ? [years, value] : [value]),
        stats(data),
        longView ? '' : years,
        incomePanel(context, { account, accounts, baseCurrency: data.baseCurrency }),
        el('div', { class: 'overview-columns' }, allocationPanel(data), topHoldings(data)))
    }, (error) => body.replaceChildren(pageError(error instanceof ApiError ? error.message : 'The portfolio could not be loaded.', load)))
  }
  load()
}
