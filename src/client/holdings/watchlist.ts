// The watchlist: businesses you would like to own, with what each earns for
// its price, most first, and your own value when you set one. instruction.md
// 10.7.
import type { PageContext } from '../app/pages.js'
import { openAssetPicker } from '../assets/asset-picker.js'
import { errorText } from '../assets/asset-sheets.js'
import { assetMark } from '../shared/asset-mark.js'
import { el } from '../shared/dom.js'
import { money, percent, shortDate } from '../shared/money.js'
import { getWatchlist, type WatchRow } from '../shared/owner-api.js'
import { iconButton, pageHeading } from '../shared/page-chrome.js'
import { segmented } from '../shared/sheet.js'
import { loadingRegion, pageEmpty, pageError, skeleton } from '../shared/page-states.js'
import { getProfile, updateAsset } from '../shared/wealth-api.js'

const times = (value: number | null): string => (value === null ? '' : `${value.toFixed(1)}x earnings`)

type Sort = 'yield' | 'value'
const SORTS: Array<[Sort, string]> = [['yield', 'Earnings yield'], ['value', 'Your value']]
let sort: Sort = 'yield'

// By your value: the deepest discount first, then above it, then no value
// set (in the earnings yield order the server gave).
export function byMargin(rows: WatchRow[]): WatchRow[] {
  return rows.map((row, index) => ({ row, index }))
    .sort((a, b) => (b.row.marginOfSafety ?? -Infinity) - (a.row.marginOfSafety ?? -Infinity) || a.index - b.index)
    .map(({ row }) => row)
}

// The price, and under it how far it is from your value when you set one:
// below it in bold, above it quiet. No green or red: those mean gain and loss.
function priceCell(row: WatchRow): HTMLElement {
  const m = row.marginOfSafety
  return el('td', {},
    el('span', { class: 'num', text: money(row.price, row.asset.currency, { isPrice: true }) }),
    m === null ? '' : el('span', { class: `cell-sub num${m >= 0 ? ' margin-below' : ''}`, title: `Your value ${money(row.valueEstimate, row.asset.currency, { isPrice: true })}`, text: `${percent(Math.abs(m))} ${m >= 0 ? 'below' : 'above'}` }))
}

// What the business earns for its price; a loss is said in one word.
function earningsCell(row: WatchRow): HTMLElement {
  const y = row.earningsYield
  if (y === null) return el('td', { class: 'num', text: percent(null) })
  if (y < 0) return el('td', { class: 'num', text: 'Loss' })
  return el('td', { class: 'num' }, percent(y), el('span', { class: 'cell-sub', text: times(row.priceEarnings) }))
}

function row(entry: WatchRow, navigate: (path: string) => void): HTMLElement {
  const href = `/assets/${entry.asset.id}`
  const tr = el('tr', {},
    el('td', {}, el('span', { class: 'asset-line' }, assetMark(entry.asset, 'small'), el('span', { class: 'asset-cell' },
      el('span', { class: 'watch-symbol' }, el('a', { href, text: entry.asset.symbol }), entry.held ? el('span', { class: 'kind-badge', text: 'Held' }) : ''),
      el('small', { text: entry.asset.name })))),
    priceCell(entry),
    earningsCell(entry),
    el('td', { class: 'num col-wide', text: percent(entry.returnOnEquity) }),
    el('td', { class: 'num col-wide', text: entry.dividendYield === null ? '' : percent(entry.dividendYield) }),
    el('td', { class: 'num col-wide', text: entry.nextEarnings ? shortDate(entry.nextEarnings) : '' }))
  tr.addEventListener('click', (event) => {
    if ((event.target as Element).closest('a')) return
    navigate(href)
  })
  return tr
}

export function renderWatchlist(main: HTMLElement, context: PageContext): void {
  const body = el('div', { class: 'holdings' }, loadingRegion('Loading the watchlist', 'watchlist', skeleton({ height: 360 })))
  const add = (): void => {
    getProfile().then((profile) => openAssetPicker({
      marketData: context.capabilities.marketData,
      baseCurrency: profile.baseCurrency,
      onPick: (asset) => { updateAsset(asset.id, { watched: true }).then(load, (error) => window.alert(errorText(error))) }
    }), (error) => window.alert(errorText(error)))
  }
  const addButton = iconButton('plus', 'Watch an asset', { primary: true })
  addButton.addEventListener('click', add)
  main.append(pageHeading(context, { title: 'Watchlist', actions: [addButton] }), body)

  function load(): void {
    getWatchlist().then((rows) => {
      if (!rows.length) {
        body.replaceChildren(pageEmpty({
          eyebrow: 'Watchlist',
          title: 'Businesses you would like to own',
          description: 'Buffett and Munger kept a list of wonderful businesses and waited for a fair price. Watch one here or with the star on its page, and this list shows what each earns for its price.',
          action: { label: 'Watch an asset', onClick: add }
        }))
        return
      }
      const valued = rows.some((entry) => entry.marginOfSafety !== null)
      const shown = valued && sort === 'value' ? byMargin(rows) : rows
      body.replaceChildren(
        valued ? segmented('Sort by', SORTS, sort, (value) => { sort = value as Sort; load() }) : '',
        el('div', { class: 'panel holdings-panel' },
          el('table', { class: 'data-table holdings-table watch-table' },
            el('thead', {}, el('tr', {},
              el('th', { scope: 'col', text: 'Asset' }),
              el('th', { scope: 'col', text: 'Price' }),
              el('th', { scope: 'col', text: 'Earnings yield', title: 'A year of earnings per share over the price: what the business earns for each dollar you would pay' }),
              el('th', { scope: 'col', class: 'col-wide', text: 'Return on equity' }),
              el('th', { scope: 'col', class: 'col-wide', text: 'Yield', title: 'Dividend yield: the last 12 months of dividends per unit over the price' }),
              el('th', { scope: 'col', class: 'col-wide', text: 'Next results' }))),
            el('tbody', {}, ...shown.map((entry) => row(entry, context.navigate))))),
        el('p', { class: 'field-hint', text: sort === 'value' && valued
          ? 'Furthest below your value first, then above it, then those without one. Set or change your value on an asset\'s page.'
          : 'Most earned for the price first; anything without earnings figures (funds, coins, listings not covered) last. Company figures come from Nasdaq (US) and TMX (Toronto). Set your own value on an asset\'s page to see, under the price, how far the price is below or above it.' }))
    }, (error) => body.replaceChildren(pageError(errorText(error), load)))
  }
  load()
}
