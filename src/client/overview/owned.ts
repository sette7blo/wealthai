// What you own, at a glance: the largest holdings and the cash as one row,
// each with its share of the value, so the shares add up to the whole; the
// rest in one line. How it is spread is on the Holdings tab. instruction.md 10.1.
import { assetMark } from '../shared/asset-mark.js'
import { el } from '../shared/dom.js'
import { money, percent } from '../shared/money.js'
import type { Asset, Summary } from '../shared/wealth-api.js'

const SHOWN = 6

export interface OwnedRow {
  asset: Asset | null
  valueBase: number
  share: number
}

// The largest first, cash among them by its size; what does not fit is
// counted with its share together.
export function ownedRows(data: Summary, shown = SHOWN): { rows: OwnedRow[], more: number, moreShare: number } {
  const total = data.summary.valueBase
  const share = (value: number): number => (total > 0 ? value / total : 0)
  const all: OwnedRow[] = data.holdings
    .filter((holding) => (holding.valueBase ?? 0) > 0)
    .map((holding) => ({ asset: holding.asset, valueBase: holding.valueBase ?? 0, share: share(holding.valueBase ?? 0) }))
  if (data.summary.cashBase > 0) all.push({ asset: null, valueBase: data.summary.cashBase, share: share(data.summary.cashBase) })
  all.sort((a, b) => b.valueBase - a.valueBase)
  const rest = all.slice(shown)
  return { rows: all.slice(0, shown), more: rest.length, moreShare: rest.reduce((sum, row) => sum + row.share, 0) }
}

function line(row: OwnedRow, currency: string): HTMLElement {
  const name = row.asset
    ? el('span', { class: 'asset-line' }, assetMark(row.asset, 'small'), el('span', { class: 'asset-cell' }, el('strong', { text: row.asset.symbol }), el('small', { text: row.asset.name })))
    : el('span', { class: 'asset-cell' }, el('strong', { text: 'Cash' }), el('small', { text: 'In your accounts' }))
  const bar = el('span')
  bar.style.width = `${Math.max(0, Math.min(1, row.share)) * 100}%`
  const body = [
    name,
    el('span', { class: 'top-holding-figures' }, el('span', { class: 'num', text: percent(row.share) }), el('span', { class: 'cell-sub num', text: money(row.valueBase, currency) })),
    el('span', { class: 'top-holding-weight', 'aria-hidden': 'true' }, bar)
  ]
  return el('li', {}, row.asset
    ? el('a', { class: 'top-holding', href: `/assets/${row.asset.id}` }, ...body)
    : el('div', { class: 'top-holding' }, ...body))
}

export function ownedPanel(data: Summary): HTMLElement {
  const { rows, more, moreShare } = ownedRows(data)
  return el('section', { class: 'panel overview-owned' },
    el('div', { class: 'panel-head' }, el('h2', { text: 'What you own' }), el('a', { class: 'button button--small button--quiet', href: '/holdings', text: 'All holdings' })),
    el('ul', { class: 'top-holdings' }, ...rows.map((row) => line(row, data.currency))),
    more ? el('p', { class: 'field-hint', text: `And ${more} more, ${percent(moreShare)} together.` }) : '')
}
