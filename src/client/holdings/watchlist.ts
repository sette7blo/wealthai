// The watchlist: businesses you would like to own, with the price next to
// your own value for them, furthest below it first. instruction.md 10.7.
import type { PageContext } from '../app/pages.js'
import { openAssetPicker } from '../assets/asset-picker.js'
import { errorText } from '../assets/asset-sheets.js'
import { assetMark } from '../shared/asset-mark.js'
import { el } from '../shared/dom.js'
import { money, percent, shortDate } from '../shared/money.js'
import { getWatchlist, type WatchRow } from '../shared/owner-api.js'
import { iconButton, pageHeading } from '../shared/page-chrome.js'
import { loadingRegion, pageEmpty, pageError, skeleton } from '../shared/page-states.js'
import { getProfile, updateAsset } from '../shared/wealth-api.js'

const times = (value: number | null): string => (value === null ? '' : `${value.toFixed(1)}x earnings`)

// "12% below your value", or "8% above"; nothing set yet says so.
function marginCell(row: WatchRow): HTMLElement {
  const m = row.marginOfSafety
  if (m === null) return el('td', {}, el('span', { class: 'muted', text: 'No value set' }))
  return el('td', {},
    el('span', { class: `num ${m >= 0 ? 'tone-gain' : 'tone-loss'}`, text: `${percent(Math.abs(m))} ${m >= 0 ? 'below' : 'above'}` }),
    el('span', { class: 'cell-sub', text: `your value ${money(row.valueEstimate, row.asset.currency, { isPrice: true })}` }))
}

function row(entry: WatchRow, navigate: (path: string) => void): HTMLElement {
  const href = `/assets/${entry.asset.id}`
  const change = entry.dayChange
  const tr = el('tr', {},
    el('td', {}, el('span', { class: 'asset-line' }, assetMark(entry.asset, 'small'), el('span', { class: 'asset-cell' },
      el('span', { class: 'watch-symbol' }, el('a', { href, text: entry.asset.symbol }), entry.held ? el('span', { class: 'kind-badge', text: 'Held' }) : ''),
      el('small', { text: entry.asset.name })))),
    el('td', {}, el('span', { class: 'num', text: money(entry.price, entry.asset.currency, { isPrice: true }) }),
      el('span', { class: `cell-sub num${change === null ? '' : change >= 0 ? ' tone-gain' : ' tone-loss'}`, text: percent(change, { signed: true }) })),
    marginCell(entry),
    el('td', { class: 'num col-wide' }, percent(entry.earningsYield), el('span', { class: 'cell-sub', text: times(entry.priceEarnings) })),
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
          description: 'Buffett and Munger kept a list of wonderful businesses and waited for a fair price. Watch one here or with the star on its page, set your value per share in its owner\'s view, and this list shows how far the price is from it.',
          action: { label: 'Watch an asset', onClick: add }
        }))
        return
      }
      body.replaceChildren(
        el('div', { class: 'panel holdings-panel' },
          el('table', { class: 'data-table holdings-table watch-table' },
            el('thead', {}, el('tr', {},
              el('th', { scope: 'col', text: 'Asset' }),
              el('th', { scope: 'col', text: 'Price' }),
              el('th', { scope: 'col', text: 'Margin', title: 'How far the price is below (or above) your own value per share' }),
              el('th', { scope: 'col', class: 'col-wide', text: 'Earnings yield', title: 'Earnings per share over the price' }),
              el('th', { scope: 'col', class: 'col-wide', text: 'Return on equity' }),
              el('th', { scope: 'col', class: 'col-wide', text: 'Yield', title: 'Dividend yield: the last 12 months of dividends per unit over the price' }),
              el('th', { scope: 'col', class: 'col-wide', text: 'Next results' }))),
            el('tbody', {}, ...rows.map((entry) => row(entry, context.navigate))))),
        el('p', { class: 'field-hint', text: 'Furthest below your value first. Company figures come from Nasdaq (US) and TMX (Toronto); the earnings date is the next results announcement. Watched stocks\' dates also appear in the Income calendar.' }))
    }, (error) => body.replaceChildren(pageError(errorText(error), load)))
  }
  load()
}
