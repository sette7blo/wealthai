// How it's spread: what the money comes to with funds seen through their
// listed holdings, or the value by sector, country or currency, behind a small
// switch; a view shows only when it has something to say. Not set names the
// holdings to fill in. instruction.md 10.2.
import { allocationChart } from '../shared/charts.js'
import { el } from '../shared/dom.js'
import { money, percent } from '../shared/money.js'
import type { Slice, Summary, Underlying, UnderlyingRow } from '../shared/wealth-api.js'

type View = 'companies' | 'sector' | 'country' | 'currency'
const GROUPS: Array<[Exclude<View, 'companies'>, string]> = [['sector', 'Sector'], ['country', 'Country'], ['currency', 'Currency']]
const COMPANY_ROWS = 10
let lastView: View = 'companies'
// Every company listed, or the first ten; kept while the page is open.
let showAll = false

function companyLine(row: UnderlyingRow): string {
  if (row.kind === 'fund') return 'Fund, holdings not read yet'
  if (row.kind === 'rest') return 'Holdings its fact sheet does not list'
  if (row.kind === 'cash' || !row.through.length) return ''
  return [row.directShare > 0 ? `${percent(row.directShare)} direct` : '', ...row.through.map((via) => `${percent(via.share)} through ${via.symbol}`)].filter(Boolean).join(', ')
}

function companies(look: Underlying, currency: string, redraw: () => void): HTMLElement {
  const shown = showAll ? look.rows : look.rows.slice(0, COMPANY_ROWS)
  const more = look.rows.slice(COMPANY_ROWS)
  const rows = shown.map((row) => {
    const text = companyLine(row)
    const bar = el('span')
    bar.style.width = `${Math.max(0, Math.min(1, row.share)) * 100}%`
    const body = [
      el('span', { class: 'asset-cell' }, el('strong', { text: row.label }), text ? el('small', { text }) : ''),
      el('span', { class: 'top-holding-figures' }, el('span', { class: 'num', text: percent(row.share) }), el('span', { class: 'cell-sub num', text: money(row.valueBase, currency) })),
      el('span', { class: 'top-holding-weight', 'aria-hidden': 'true' }, bar)
    ]
    return el('li', {}, row.assetId !== null
      ? el('a', { class: 'top-holding', href: `/assets/${row.assetId}` }, ...body)
      : el('div', { class: 'top-holding' }, ...body))
  })
  const rest = more.reduce((sum, row) => sum + row.share, 0)
  return el('div', {},
    el('ul', { class: 'top-holdings' }, ...rows),
    more.length ? moreToggle(more.length, rest, look.rows.length, redraw) : '',
    el('p', { class: 'field-hint', text: `Funds are seen through the holdings their fact sheet lists: ${look.coverage.map((fund) => `${fund.symbol} ${percent(fund.covered)} of the fund`).join(', ')}.` }))
}

function moreToggle(hidden: number, share: number, total: number, redraw: () => void): HTMLElement {
  const button = el('button', { type: 'button', class: 'button button--small button--quiet', 'aria-expanded': String(showAll), text: showAll ? 'Show fewer' : `Show all ${total}` })
  button.addEventListener('click', () => {
    showAll = !showAll
    redraw()
    document.querySelector<HTMLButtonElement>('.companies-more button')?.focus()
  })
  return el('p', { class: 'field-hint companies-more' }, showAll ? '' : `And ${hidden} more, ${percent(share)} together. `, button)
}

// The holdings with no sector or country, each linking to its page.
function notSet(slices: Slice[], view: 'sector' | 'country'): HTMLElement | '' {
  const assets = slices.find((slice) => slice.key === '')?.assets ?? []
  if (!assets.length) return ''
  const links = assets.flatMap((asset, index) => [index ? ', ' : '', el('a', { href: `/assets/${asset.id}`, text: asset.symbol })])
  return el('p', { class: 'field-hint' }, `No ${view} yet for `, ...links, '. Set it on each one\'s page.')
}

export function spreadPanel(data: Summary): HTMLElement | '' {
  const look = data.underlying
  const views: Array<[View, string]> = [
    ...(look ? [['companies', 'Companies'] as [View, string]] : []),
    ...GROUPS.filter(([key]) => data.allocation[key].length >= 2)
  ]
  if (!views.length) return ''
  if (!views.some(([key]) => key === lastView)) lastView = views[0][0]
  const holder = el('div', { class: 'holdings-spread-body' })
  const switcher = el('div', { class: 'segmented', role: 'group', 'aria-label': 'Show' }, ...views.map(([key, label]) => {
    const button = el('button', { type: 'button', 'data-view': key, text: label })
    button.addEventListener('click', () => draw(key))
    return button
  }))
  const draw = (view: View): void => {
    lastView = view
    for (const button of switcher.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.view === view))
    if (view === 'companies') return holder.replaceChildren(look ? companies(look, data.currency, () => draw('companies')) : '')
    const slices = data.allocation[view]
    holder.replaceChildren(allocationChart(slices, data.currency, `By ${view}`), view === 'currency' ? '' : notSet(slices, view))
  }
  draw(lastView)
  return el('section', { class: 'panel holdings-spread' },
    el('div', { class: 'holdings-spread-head' }, el('h2', { text: 'How it\'s spread' }), views.length > 1 ? switcher : ''),
    holder)
}
