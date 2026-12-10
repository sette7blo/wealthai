// What you own: the largest holdings with their weight, what they come to
// with funds seen through their listed holdings, or the value grouped by
// sector, country, currency, account or asset class; a grouping shows only
// when it has two groups or more. instruction.md 10.1.
import { assetMark } from '../shared/asset-mark.js'
import { allocationChart } from '../shared/charts.js'
import { el } from '../shared/dom.js'
import { pct } from '../shared/figures.js'
import { money, percent } from '../shared/money.js'
import { choiceGroup } from '../shared/sheet.js'
import type { AllocationKey, Underlying, UnderlyingRow, Summary } from '../shared/wealth-api.js'

type View = 'holdings' | 'underlying' | AllocationKey
const UNDERLYING_ROWS = 15
const GROUPS: Array<[AllocationKey, string]> = [['sector', 'Sector'], ['country', 'Country'], ['currency', 'Currency'], ['account', 'Account'], ['kind', 'Asset class']]
let lastView: View = 'holdings'

function holdingsList(data: Summary): HTMLElement {
  const rows = data.holdings.map((holding) => el('li', {},
    el('a', { class: 'top-holding', href: `/assets/${holding.asset.id}` },
      el('span', { class: 'asset-line' }, assetMark(holding.asset, 'small'), el('span', { class: 'asset-cell' }, el('strong', { text: holding.asset.symbol }), el('small', { text: holding.asset.name }))),
      el('span', { class: 'top-holding-figures' },
        el('span', { class: 'num', text: money(holding.valueBase, data.currency) }),
        el('span', { class: 'cell-sub' }, pct(holding.costBase ? (holding.unrealizedBase ?? 0) / holding.costBase : null, { signed: true, toned: true }), ` · ${percent(holding.weight ?? null)}`)),
      el('span', { class: 'top-holding-weight', 'aria-hidden': 'true' }, el('span', { style: `width: ${Math.max(0, Math.min(1, holding.weight ?? 0)) * 100}%` })))))
  return el('ul', { class: 'top-holdings' }, ...rows)
}

function underlyingLine(row: UnderlyingRow): string {
  if (row.kind === 'fund') return 'Fund, its holdings not read yet'
  if (row.kind === 'rest') return 'Holdings its fact sheet does not list'
  if (row.kind === 'cash' || !row.through.length) return ''
  return [row.directShare > 0 ? `${percent(row.directShare)} direct` : '', ...row.through.map((via) => `${percent(via.share)} through ${via.symbol}`)].filter(Boolean).join(' · ')
}

function underlyingList(data: Summary, look: Underlying): HTMLElement {
  const shown = look.rows.slice(0, UNDERLYING_ROWS)
  const more = look.rows.slice(UNDERLYING_ROWS)
  const rows = shown.map((row) => {
    const line = underlyingLine(row)
    const body = [
      el('span', { class: 'asset-cell' }, el('strong', { text: row.label }), line ? el('small', { text: line }) : ''),
      el('span', { class: 'top-holding-figures' }, el('span', { class: 'num', text: percent(row.share) }), el('span', { class: 'cell-sub num', text: money(row.valueBase, data.currency) })),
      el('span', { class: 'top-holding-weight', 'aria-hidden': 'true' }, el('span', { style: `width: ${Math.max(0, Math.min(1, row.share)) * 100}%` }))
    ]
    return el('li', {}, row.assetId !== null
      ? el('a', { class: 'top-holding', href: `/assets/${row.assetId}` }, ...body)
      : el('div', { class: 'top-holding' }, ...body))
  })
  const rest = more.reduce((sum, row) => sum + row.share, 0)
  return el('div', {},
    el('ul', { class: 'top-holdings' }, ...rows),
    more.length ? el('p', { class: 'field-hint', text: `And ${more.length} more, ${percent(rest)} together.` }) : '',
    el('p', { class: 'field-hint', text: `Funds are seen through the holdings their fact sheet lists: ${look.coverage.map((fund) => `${fund.symbol} ${percent(fund.covered)} of the fund`).join(', ')}.` }))
}

export function ownedPanel(data: Summary): HTMLElement {
  const groups = GROUPS.filter(([key]) => data.allocation[key].length >= 2)
  const look = data.underlying
  if (lastView === 'underlying' ? !look : lastView !== 'holdings' && !groups.some(([key]) => key === lastView)) lastView = 'holdings'
  const holder = el('div')
  const draw = (view: View): void => {
    lastView = view
    if (view === 'holdings') return holder.replaceChildren(holdingsList(data))
    if (view === 'underlying') return holder.replaceChildren(look ? underlyingList(data, look) : '')
    const slices = data.allocation[view]
    holder.replaceChildren(allocationChart(slices, data.currency, `By ${GROUPS.find(([key]) => key === view)?.[1].toLowerCase()}`))
    if ((view === 'country' || view === 'sector') && slices.some((slice) => slice.key === '')) {
      holder.append(el('p', { class: 'field-hint', text: `Set ${view === 'country' ? 'a country' : 'a sector'} on each asset's page to fill this in.` }))
    }
  }
  draw(lastView)
  return el('section', { class: 'panel overview-owned' },
    el('div', { class: 'panel-head' }, el('h2', { text: 'What you own' }), el('a', { class: 'button button--small button--quiet', href: '/holdings', text: 'All holdings' })),
    groups.length || look ? choiceGroup('Show', [['holdings', 'Largest'], ...(look ? [['underlying', 'Underlying'] as [string, string]] : []), ...groups], lastView, (value) => draw(value as View)) : '',
    holder)
}
