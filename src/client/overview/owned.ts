// What you own: the largest holdings with their weight, or the value grouped
// by sector, country, currency, account or asset class; a grouping shows only
// when it has two groups or more. instruction.md 10.1.
import { assetMark } from '../shared/asset-mark.js'
import { allocationChart } from '../shared/charts.js'
import { el } from '../shared/dom.js'
import { pct } from '../shared/figures.js'
import { money, percent } from '../shared/money.js'
import { choiceGroup } from '../shared/sheet.js'
import type { AllocationKey, Summary } from '../shared/wealth-api.js'

type View = 'holdings' | AllocationKey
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

export function ownedPanel(data: Summary): HTMLElement {
  const groups = GROUPS.filter(([key]) => data.allocation[key].length >= 2)
  if (lastView !== 'holdings' && !groups.some(([key]) => key === lastView)) lastView = 'holdings'
  const holder = el('div')
  const draw = (view: View): void => {
    lastView = view
    if (view === 'holdings') return holder.replaceChildren(holdingsList(data))
    const slices = data.allocation[view]
    holder.replaceChildren(allocationChart(slices, data.currency, `By ${GROUPS.find(([key]) => key === view)?.[1].toLowerCase()}`))
    if ((view === 'country' || view === 'sector') && slices.some((slice) => slice.key === '')) {
      holder.append(el('p', { class: 'field-hint', text: `Set ${view === 'country' ? 'a country' : 'a sector'} on each asset's page to fill this in.` }))
    }
  }
  draw(lastView)
  return el('section', { class: 'panel overview-owned' },
    el('div', { class: 'panel-head' }, el('h2', { text: 'What you own' }), el('a', { class: 'button button--small button--quiet', href: '/holdings', text: 'All holdings' })),
    groups.length ? choiceGroup('Show', [['holdings', 'Largest'], ...groups], lastView, (value) => draw(value as View)) : '',
    holder)
}
