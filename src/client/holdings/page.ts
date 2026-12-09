// Holdings: every position, all accounts added together, with what it cost,
// what it is worth and its share. instruction.md 10.2.
import type { PageContext } from '../app/pages.js'
import { assetMark } from '../shared/asset-mark.js'
import { el } from '../shared/dom.js'
import { amount, pct, warningsNote } from '../shared/figures.js'
import { ApiError } from '../shared/http.js'
import { money, percent, quantity } from '../shared/money.js'
import { iconButton, pageHeading } from '../shared/page-chrome.js'
import { loadingRegion, pageEmpty, pageError, skeleton } from '../shared/page-states.js'
import { choiceGroup } from '../shared/sheet.js'
import { getIncomeSummary } from '../shared/income-api.js'
import { ASSET_KINDS, getHoldings, listAccounts, type CashHolding, type Holding } from '../shared/wealth-api.js'

function kindLabel(kind: string): string {
  return ASSET_KINDS.find(([key]) => key === kind)?.[1] ?? kind
}

// Yields by asset id: the last 12 months of dividends per unit over the price.
type Yields = Map<number, number | null>

function row(holding: Holding, base: string, navigate: (path: string) => void, closed: boolean, yields: Yields): HTMLElement {
  const href = `/assets/${holding.asset.id}`
  const unrealizedPct = holding.costBase ? (holding.unrealizedBase ?? 0) / holding.costBase : null
  const paying = !closed && yields.has(holding.asset.id)
  const tr = el('tr', {},
    el('td', {}, el('span', { class: 'asset-line' }, assetMark(holding.asset, 'small'), el('span', { class: 'asset-cell' }, el('a', { href, text: holding.asset.symbol }), el('small', { text: holding.asset.name })))),
    el('td', { class: 'col-wide' }, el('span', { class: 'kind-badge', text: kindLabel(holding.asset.kind) })),
    el('td', { class: 'num col-wide', text: closed ? '—' : quantity(holding.quantity) }),
    el('td', { class: 'num col-wide', text: money(holding.averagePrice, holding.asset.currency, { isPrice: true }) }),
    el('td', { class: 'num col-wide', text: money(holding.price, holding.asset.currency, { isPrice: true }) }),
    closed
      ? el('td', {}, amount(holding.realizedBase, base, { signed: true, toned: true }), el('span', { class: 'cell-sub', text: 'realized' }))
      : el('td', {}, amount(holding.valueBase, base), el('span', { class: 'cell-sub' }, amount(holding.dayChangeBase, base, { signed: true, toned: true }))),
    closed ? el('td', { class: 'num', text: '' }) : el('td', {}, amount(holding.unrealizedBase, base, { signed: true, toned: true }), el('span', { class: 'cell-sub' }, pct(unrealizedPct, { signed: true, toned: true }))),
    el('td', { class: 'num col-wide', text: paying ? percent(yields.get(holding.asset.id) ?? null) : '' }),
    // On a phone the yield column is hidden; the yield moves under the weight.
    el('td', { class: 'num' }, closed ? '' : percent(holding.weight ?? null),
      paying ? el('span', { class: 'cell-sub holdings-yield-sub', text: `${percent(yields.get(holding.asset.id) ?? null)} yield` }) : ''))
  tr.addEventListener('click', (event) => {
    if ((event.target as Element).closest('a')) return
    navigate(href)
  })
  return tr
}

function table(holdings: Holding[], base: string, navigate: (path: string) => void, yields: Yields, closed = false): HTMLElement {
  return el('div', { class: 'panel holdings-panel' },
    el('table', { class: 'data-table holdings-table' },
      el('thead', {}, el('tr', {},
        el('th', { scope: 'col', text: 'Asset' }),
        el('th', { scope: 'col', class: 'col-wide', text: 'Class' }),
        el('th', { scope: 'col', class: 'col-wide', text: 'Quantity' }),
        el('th', { scope: 'col', class: 'col-wide', text: 'Avg. price' }),
        el('th', { scope: 'col', class: 'col-wide', text: 'Price' }),
        el('th', { scope: 'col', text: closed ? 'Result' : `Value, ${base}` }),
        el('th', { scope: 'col', text: closed ? '' : 'Unrealized' }),
        el('th', { scope: 'col', class: 'col-wide', text: closed ? '' : 'Yield', title: closed ? null : 'Dividend yield: the last 12 months of dividends per unit over today\'s price' }),
        el('th', { scope: 'col', text: closed ? '' : 'Weight' }))),
      el('tbody', {}, ...holdings.map((holding) => row(holding, base, navigate, closed, yields)))))
}

// Cash of the accounts that track it, in its own currency and the reporting one.
function cashPanel(cash: CashHolding[], base: string): HTMLElement {
  return el('section', { class: 'stack' },
    el('h2', { class: 'holdings-closed-title', text: 'Cash' }),
    el('div', { class: 'panel holdings-panel' },
      el('table', { class: 'data-table holdings-table holdings-cash' },
        el('thead', {}, el('tr', {},
          el('th', { scope: 'col', text: 'Account' }),
          el('th', { scope: 'col', text: 'Currency' }),
          el('th', { scope: 'col', text: 'Amount' }),
          el('th', { scope: 'col', text: `Value, ${base}` }))),
        el('tbody', {}, ...cash.map((entry) => el('tr', {},
          el('td', {}, el('a', { href: `/transactions?account=${entry.accountId}`, text: entry.accountName })),
          el('td', { text: entry.currency }),
          el('td', {}, amount(entry.amount, entry.currency, { toned: entry.amount < 0 })),
          el('td', {}, amount(entry.valueBase, base))))))))
}

export function renderHoldings(main: HTMLElement, context: PageContext): void {
  const account = Number(context.query.get('account')) || null
  const showClosed = context.query.get('closed') === '1'
  const body = el('div', { class: 'holdings' }, loadingRegion('Loading holdings', 'holdings', skeleton({ height: 44 }), skeleton({ height: 360 })))
  const query = (next: { account?: number | null, closed?: boolean }): string => {
    const params = new URLSearchParams()
    const a = next.account === undefined ? account : next.account
    if (a) params.set('account', String(a))
    if (next.closed ?? showClosed) params.set('closed', '1')
    const text = params.toString()
    return text ? `/holdings?${text}` : '/holdings'
  }
  main.append(pageHeading(context, { title: 'Holdings', actions: [iconButton('plus', 'Add a transaction', { href: '/transactions?add=1', primary: true })] }), body)

  const load = (): void => {
    const noIncome = { holdings: [] as Array<{ assetId: number, yield: number | null }> }
    Promise.all([getHoldings({ account, closed: showClosed }), listAccounts(), getIncomeSummary(account).catch(() => noIncome)]).then(([data, accounts, income]) => {
      const yields: Yields = new Map(income.holdings.map((entry) => [entry.assetId, entry.yield]))
      const open = accounts.filter((entry) => !entry.archived)
      const filters = el('div', { class: 'holdings-filters' },
        open.length > 1 ? choiceGroup('Account', [['all', 'All accounts'], ...open.map((entry): [string, string] => [String(entry.id), entry.name])], account ? String(account) : 'all',
          (value) => context.navigate(query({ account: value === 'all' ? null : Number(value) }), { replace: true })) : null)
      if (!data.holdings.length && !data.closed.length && !data.cash.length) {
        body.replaceChildren(filters, pageEmpty({ eyebrow: 'Holdings', title: account ? 'Nothing held in this account' : 'Nothing held yet', description: 'Positions appear here once you record a buy or import your trades.', action: { label: 'Add a transaction', href: '/transactions?add=1' } }))
        return
      }
      const closedToggle = el('a', { class: 'button button--small button--quiet', href: query({ closed: !showClosed }), text: showClosed ? 'Hide sold positions' : 'Show sold positions' })
      body.replaceChildren(filters, warningsNote(data.warnings) ?? '',
        data.holdings.length ? table(data.holdings, data.currency, context.navigate, yields) : el('p', { class: 'muted', text: 'Nothing is held right now.' }),
        data.cash.length ? cashPanel(data.cash, data.currency) : '',
        el('div', { class: 'row' }, closedToggle),
        showClosed && data.closed.length ? el('section', { class: 'stack' }, el('h2', { class: 'holdings-closed-title', text: 'Sold positions' }), table(data.closed, data.currency, context.navigate, yields, true)) : '')
    }, (error) => body.replaceChildren(pageError(error instanceof ApiError ? error.message : 'Holdings could not be loaded.', load)))
  }
  load()
}
