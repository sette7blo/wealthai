// Results by period: what was realized, paid out and paid in fees each year,
// quarter or month, with each sale's asset on opening a row. instruction.md 10.7.
import type { PageContext } from '../app/pages.js'
import { el } from '../shared/dom.js'
import { amount, warningsNote } from '../shared/figures.js'
import { ApiError } from '../shared/http.js'
import { privacyOn } from '../shared/money.js'
import { pageHeading } from '../shared/page-chrome.js'
import { loadingRegion, pageEmpty, pageError, skeleton } from '../shared/page-states.js'
import { choiceGroup } from '../shared/sheet.js'
import { getPeriods, listAccounts, type Account, type PeriodGroup, type Periods } from '../shared/wealth-api.js'
import { periodsCsv } from './results-csv.js'

const GROUPS: Array<[PeriodGroup, string]> = [['year', 'Year'], ['quarter', 'Quarter'], ['month', 'Month']]
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function periodLabel(period: string): string {
  const month = /^(\d{4})-(\d{2})$/.exec(period)
  if (month) return `${MONTHS[Number(month[2]) - 1]} ${month[1]}`
  const quarter = /^(\d{4})-Q(\d)$/.exec(period)
  return quarter ? `Q${quarter[2]} ${quarter[1]}` : period
}

function detail(period: Periods['periods'][number], currency: string): HTMLElement {
  const line = (label: string, value: number, signed = false): HTMLElement => el('li', {},
    el('span', { text: label }), amount(value, currency, { signed, toned: signed }))
  // Fees charged to the account itself come off the realized result too.
  const accountLevel = period.realized - period.assets.reduce((sum, entry) => sum + entry.realized, 0)
  const realized = [
    ...period.assets.map((entry) => line(entry.asset ? `${entry.asset.symbol} · ${entry.asset.name}` : 'Removed asset', entry.realized, true)),
    ...(Math.abs(accountLevel) >= 0.005 ? [line('Account fees', accountLevel, true)] : [])
  ]
  return el('div', { class: 'results-detail' },
    el('div', {},
      el('h3', { text: 'Realized' }),
      realized.length ? el('ul', {}, ...realized) : el('p', { class: 'muted', text: 'No sales.' })),
    el('div', {},
      el('h3', { text: 'Income' }),
      el('ul', {}, line('Dividends, gross', period.dividendsGross), line('Withheld', period.withheld), line('Dividends received', period.dividends), line('Interest and rewards', period.income))),
    el('div', {},
      el('h3', { text: 'Fees' }),
      el('ul', {}, line('On trades', period.tradingFees), line('Account and custody', period.accountFees))))
}

function table(data: Periods): HTMLElement {
  const c = data.currency
  const body = el('tbody', {})
  for (const period of data.periods) {
    const open = el('button', { type: 'button', class: 'results-toggle', 'aria-expanded': 'false', text: periodLabel(period.period) })
    const extra = el('tr', { class: 'results-extra', hidden: true }, el('td', { colspan: 5 }, detail(period, c)))
    const row = el('tr', {},
      el('th', { scope: 'row' }, open),
      el('td', {}, amount(period.realized, c, { signed: true, toned: true })),
      el('td', {}, amount(period.dividends, c)),
      el('td', { class: 'col-wide' }, amount(period.income, c)),
      el('td', {}, amount(period.fees, c)))
    const toggle = (): void => {
      extra.hidden = !extra.hidden
      open.setAttribute('aria-expanded', String(!extra.hidden))
    }
    row.addEventListener('click', toggle)
    body.append(row, extra)
  }
  const t = data.totals
  return el('div', { class: 'panel results-panel' },
    el('table', { class: 'data-table results-table' },
      el('thead', {}, el('tr', {},
        el('th', { scope: 'col', text: 'Period' }),
        el('th', { scope: 'col', text: 'Realized' }),
        el('th', { scope: 'col', text: 'Dividends' }),
        el('th', { scope: 'col', class: 'col-wide', text: 'Interest and rewards' }),
        el('th', { scope: 'col', text: 'Fees' }))),
      body,
      el('tfoot', {}, el('tr', {},
        el('th', { scope: 'row', text: 'Total' }),
        el('td', {}, amount(t.realized, c, { signed: true, toned: true })),
        el('td', {}, amount(t.dividends, c)),
        el('td', { class: 'col-wide' }, amount(t.income, c)),
        el('td', {}, amount(t.fees, c))))),
    el('p', { class: 'field-hint', text: `In ${c}, each at its day's rate. Realized is after fees on the sale and standalone fees. Dividends are after withholding. Open a period for its sales, dividends and fees.` }))
}

function download(data: Periods): void {
  const url = URL.createObjectURL(new Blob([periodsCsv(data)], { type: 'text/csv' }))
  const link = el('a', { href: url, download: `wealthai-results-${data.group}.csv` })
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function renderResults(main: HTMLElement, context: PageContext): void {
  const state = {
    group: (GROUPS.some(([key]) => key === context.query.get('group')) ? context.query.get('group') : 'year') as PeriodGroup,
    account: Number(context.query.get('account')) || null,
    from: context.query.get('from') ?? '',
    to: context.query.get('to') ?? ''
  }
  const body = el('div', { class: 'results' }, loadingRegion('Loading results', 'results', skeleton({ height: 44 }), skeleton({ height: 320 })))
  const exportButton = el('button', { type: 'button', class: 'button button--small', text: 'Export CSV', disabled: true })
  let current: Periods | null = null
  exportButton.addEventListener('click', () => { if (current) download(current) })
  main.append(pageHeading(context, { title: 'Results', eyebrow: privacyOn() ? 'Amounts hidden' : 'By period', back: { href: '/', label: 'Overview' }, actions: [exportButton] }), body)

  const url = (): string => {
    const params = new URLSearchParams()
    if (state.group !== 'year') params.set('group', state.group)
    if (state.account) params.set('account', String(state.account))
    if (state.from) params.set('from', state.from)
    if (state.to) params.set('to', state.to)
    const text = params.toString()
    return text ? `/results?${text}` : '/results'
  }
  const filters = (accounts: Account[]): HTMLElement => {
    const open = accounts.filter((account) => !account.archived)
    const dateInput = (name: 'from' | 'to', label: string): HTMLElement => {
      const input = el('input', { class: 'input', type: 'date', value: state[name] })
      input.addEventListener('change', () => {
        state[name] = input.value
        context.navigate(url(), { replace: true })
      })
      return el('label', { class: 'field' }, el('span', { class: 'field-label', text: label }), input)
    }
    return el('div', { class: 'results-filters' },
      open.length > 1
        ? choiceGroup('Accounts', [['all', 'All accounts'], ...open.map((account): [string, string] => [String(account.id), account.name])], state.account ? String(state.account) : 'all', (value) => {
          state.account = value === 'all' ? null : Number(value)
          context.navigate(url(), { replace: true })
        })
        : '',
      choiceGroup('Group by', GROUPS, state.group, (value) => {
        state.group = value as PeriodGroup
        context.navigate(url(), { replace: true })
      }),
      el('div', { class: 'results-dates' }, dateInput('from', 'From'), dateInput('to', 'To')))
  }

  const load = (): void => {
    Promise.all([getPeriods(state), listAccounts()]).then(([data, accounts]) => {
      current = data
      exportButton.disabled = !data.periods.length
      body.replaceChildren(filters(accounts), warningsNote(data.warnings) ?? '',
        data.periods.length
          ? table(data)
          : pageEmpty({ compact: true, title: 'Nothing in this range', description: 'Sales, dividends, interest and fees show here by the period they fall in.' }))
    }, (error) => body.replaceChildren(pageError(error instanceof ApiError ? error.message : 'The results could not be loaded.', load)))
  }
  load()
}
