// One asset: the position across accounts, its price over time and its
// transactions. instruction.md 10.3.
import type { PageContext } from '../app/pages.js'
import { openTransactionSheet } from '../transactions/transaction-sheet.js'
import { transactionList } from '../transactions/transaction-list.js'
import { lineChart } from '../shared/charts.js'
import { assetMark } from '../shared/asset-mark.js'
import { el } from '../shared/dom.js'
import { amount, pct, statTile } from '../shared/figures.js'
import { money, percent, quantity, shortDate } from '../shared/money.js'
import { iconButton, pageHeading } from '../shared/page-chrome.js'
import { loadingRegion, pageError, skeleton } from '../shared/page-states.js'
import { choiceGroup } from '../shared/sheet.js'
import { ASSET_KINDS, deleteAsset, getAsset, getAssetPosition, getPrices, getProfile, listAccounts, listAssets, listTransactions, updateAsset, type Asset } from '../shared/wealth-api.js'
import { getIncomeSummary } from '../shared/income-api.js'
import { listConversations, openAdviser } from '../shared/adviser-api.js'
import { errorText, openEditAsset, openSetMer, openSetPrice } from './asset-sheets.js'
import { dividendRecordSection } from './dividend-record.js'
import { ownerSection } from './owner.js'
import { factSheetSection } from './fact-sheet.js'

const RANGES: Array<[string, string, number | null]> = [['1m', '1M', 31], ['6m', '6M', 183], ['1y', '1Y', 366], ['5y', '5Y', 1827], ['all', 'All', null]]
const SOURCES: Record<string, string> = { yahoo: 'Yahoo Finance', coingecko: 'CoinGecko', manual: 'Priced by hand' }

// A fund's yearly fee: its MER and about what it takes a year from what you
// hold, already inside the price; or a way to add it.
function merTile(asset: Asset, valueBase: number | null, base: string, edit: () => void): HTMLElement {
  const button = el('button', { type: 'button', class: 'link-button', text: asset.mer === null ? 'Add it from the fact sheet' : 'Change' })
  button.addEventListener('click', edit)
  const value = asset.mer === null
    ? el('span', { class: 'muted', text: 'Not set' })
    : el('span', { class: 'num', text: `${asset.mer.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%` })
  const yearly = asset.mer !== null && valueBase !== null ? valueBase * asset.mer / 100 : null
  return statTile('Fund fee (MER)', value,
    el('span', { class: 'mer-sub' }, yearly === null ? '' : `about ${money(yearly, base)} a year`, button),
    'The management expense ratio: what the fund takes from its assets each year to run, management fee included. It is already taken out of the price, so your returns include it; this shows what it costs you, on today\'s value.')
}

// How often the Adviser was asked about this asset, opening those talks.
function adviserLine(assetId: number): HTMLElement {
  const holder = el('p', { class: 'asset-adviser' })
  const focus = { kind: 'asset' as const, id: assetId }
  listConversations(focus).then((list) => {
    if (!list.length) return
    const link = el('button', { type: 'button', class: 'asset-adviser__link', text: `Talked about with the Adviser ${list.length === 1 ? 'once' : `${list.length} times`}` })
    link.addEventListener('click', () => openAdviser({ focus, list: true }))
    holder.append(link)
  }, () => {})
  return holder
}

function chartPanel(asset: Asset): HTMLElement {
  const holder = el('div', {}, skeleton({ height: 220 }))
  const draw = (key: string): void => {
    const days = RANGES.find(([id]) => id === key)?.[2] ?? null
    const from = days ? new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10) : undefined
    getPrices(asset.id, from).then((prices) => {
      holder.replaceChildren(lineChart(prices.map((point) => ({ date: point.date, value: point.close })), (value) => money(value, asset.currency, { isPrice: true }), `Price of ${asset.symbol}`))
    }, (error) => holder.replaceChildren(el('p', { class: 'field-error', text: errorText(error) })))
  }
  draw('1y')
  return el('section', { class: 'panel' },
    el('div', { class: 'panel-head' }, el('h2', { text: 'Price' }), choiceGroup('Range', RANGES.map(([key, label]): [string, string] => [key, label]), '1y', draw)),
    holder)
}

// Where this asset's other transactions are: in accounts left out of All
// accounts, each a link to its own Activity. instruction.md 4.
function leftOutNote(accounts: Array<{ id: number, name: string }>, others: boolean): HTMLElement | null {
  if (!accounts.length) return null
  const links = accounts.flatMap((account, i) => [i ? ', ' : '', el('a', { href: `/transactions?account=${account.id}`, text: account.name })])
  return el('p', { class: 'muted asset-left-out' }, others ? 'Also traded in ' : 'Its transactions are in ', ...links, ', left out of All accounts.')
}

export function renderAsset(main: HTMLElement, context: PageContext): void {
  const id = Number(context.params.id)
  const body = el('div', { class: 'asset-page' }, loadingRegion('Loading the asset', 'asset-page', skeleton({ height: 96 }), skeleton({ height: 260 })))
  const heading = el('div')
  main.append(heading, body)

  const load = (): void => {
    // Income figures are extra: the page shows without them.
    Promise.all([getAsset(id), getAssetPosition(id), listTransactions({ asset: id }), listAccounts(), listAssets(), getProfile(), getIncomeSummary().catch(() => null)]).then(([asset, position, transactions, accounts, assets, profile, income]) => {
      const lookup = { accounts: new Map(accounts.map((entry) => [entry.id, entry])), assets: new Map(assets.map((entry) => [entry.id, entry])) }
      const base = position.baseCurrency
      const sheet = (transaction?: typeof transactions[number]): void => openTransactionSheet({
        accounts, assets: lookup.assets, baseCurrency: profile.baseCurrency, marketData: context.capabilities.marketData, transaction, preset: { assetId: asset.id }, onSaved: load
      })
      const edit = iconButton('edit', 'Edit details')
      edit.addEventListener('click', () => openEditAsset(asset, load, { hasTransactions: transactions.length > 0 }))
      const price = iconButton('coins', 'Set a price')
      price.addEventListener('click', () => openSetPrice(asset, load))
      // Watching keeps the asset on the watchlist, held or not.
      const watch = iconButton('star', asset.watched ? 'Stop watching' : 'Watch', { pressed: asset.watched })
      watch.classList.add('watch-button')
      watch.addEventListener('click', () => {
        updateAsset(asset.id, { watched: !asset.watched }).then(load, (error) => window.alert(errorText(error)))
      })
      const add = iconButton('plus', 'Add a transaction', { primary: true })
      add.addEventListener('click', () => sheet())
      const kind = ASSET_KINDS.find(([key]) => key === asset.kind)?.[1] ?? asset.kind
      heading.replaceChildren(pageHeading(context, { title: asset.symbol, eyebrow: `${kind} · ${asset.currency} · ${SOURCES[asset.provider]}`, back: !position.holding && asset.watched ? { href: '/watchlist', label: 'Watchlist' } : { href: '/holdings', label: 'Holdings' }, actions: [watch, edit, price, add] }))

      const holding = position.holding
      const open = holding && holding.quantity > 0
      const unrealizedPct = holding?.costBase ? (holding.unrealizedBase ?? 0) / holding.costBase : null
      const paying = income?.holdings.find((row) => row.assetId === asset.id) ?? null
      const yieldLine = paying
        ? `${percent(paying.yieldOnCost)} on your cost${paying.next ? ` · next ${shortDate(paying.next.payDate ?? paying.next.exDate)}${paying.next.estimated ? ' (estimated)' : ''}` : ''}`
        : null
      const fund = asset.kind === 'etf' || asset.kind === 'fund'
      const details = [asset.name, asset.isin, asset.country, asset.sector, asset.website].filter(Boolean).join(' · ')
      const remove = el('button', { type: 'button', class: 'button button--small button--danger', text: 'Delete asset' })
      remove.addEventListener('click', async () => {
        if (!window.confirm(`Delete ${asset.symbol} and its prices?`)) return
        try {
          await deleteAsset(asset.id)
          context.navigate('/holdings')
        } catch (error) {
          window.alert(errorText(error))
        }
      })

      body.replaceChildren(
        el('div', { class: 'asset-line asset-intro' }, assetMark(asset, 'large'), el('p', { class: 'asset-details muted', text: details })),
        context.capabilities.adviser && profile.adviser ? adviserLine(asset.id) : '',
        holding ? el('section', { class: 'stat-grid', 'aria-label': 'Position' },
          statTile('Value', amount(open ? holding.valueBase : 0, base), open ? `${quantity(holding.quantity)} units` : 'sold out',
            `What your units are worth at the last price, in ${base}.`),
          statTile('Price', el('span', { class: 'num', text: money(holding.price, asset.currency, { isPrice: true }) }), holding.averagePrice ? `average cost ${money(holding.averagePrice, asset.currency, { isPrice: true })}` : null,
            'The last price of one unit. The average cost is what you paid per unit you still hold, fees included.'),
          statTile('Unrealized', amount(open ? holding.unrealizedBase : 0, base, { signed: true, toned: true }), pct(unrealizedPct, { signed: true, toned: true }),
            'The gain or loss on the units you hold: today\'s value less what they cost. It becomes realized only when you sell.'),
          statTile('Realized', amount(holding.realizedBase, base, { signed: true, toned: true }), 'from sales',
            'Gains and losses locked in by selling units of this asset, after fees.'),
          paying ? statTile('Dividend yield', pct(paying.yield), yieldLine,
            'The last 12 months of dividends per unit over today\'s price: what a year of dividends pays on the money the shares are worth now. On your cost: the same dividends over your average price.') : '',
          statTile('Dividends', amount(holding.dividendsBase, base, { toned: true }), 'received, after withholding',
            'Dividends from this asset you recorded, after tax withheld at the source. Paid dividends you have not recorded yet appear on the Overview to record.'),
          statTile('Weight', el('span', { class: 'num', text: percent(holding.weight ?? null) }), 'of the portfolio',
            'This holding\'s share of the value of everything you hold.'),
          fund ? merTile(asset, open ? holding.valueBase : 0, base, () => openSetMer(asset, load)) : '') : '',
        chartPanel(asset),
        fund ? factSheetSection(asset, { adviser: context.capabilities.adviser && profile.adviser, onMer: load }) : '',
        ownerSection(asset, () => load(), { adviser: context.capabilities.adviser && profile.adviser }),
        dividendRecordSection(asset.id, (due) => openTransactionSheet({
          accounts, assets: lookup.assets, baseCurrency: profile.baseCurrency, marketData: context.capabilities.marketData, onSaved: load,
          preset: { accountId: due.accountId, assetId: due.assetId, type: 'dividend', date: due.date, amount: due.amount, fee: due.withheld || undefined, currency: due.currency }
        })),
        position.accounts.length > 1 ? el('section', { class: 'panel' },
          el('div', { class: 'panel-head' }, el('h2', { text: 'By account' })),
          el('table', { class: 'data-table' },
            el('thead', {}, el('tr', {}, el('th', { text: 'Account' }), el('th', { text: 'Units' }), el('th', { text: `Value, ${base}` }), el('th', { text: 'Unrealized' }))),
            el('tbody', {}, ...position.accounts.map((entry) => el('tr', {},
              el('td', { text: entry.account.name }),
              el('td', { class: 'num', text: quantity(entry.quantity) }),
              el('td', {}, amount(entry.valueBase, base)),
              el('td', {}, amount(entry.valueBase !== null && entry.costBase !== null ? entry.valueBase - entry.costBase : null, base, { signed: true, toned: true }))))))) : '',
        el('section', { class: 'stack' },
          el('h2', { class: 'asset-section-title', text: 'Transactions' }),
          transactions.length ? transactionList(transactions, lookup, (t) => sheet(t)) : leftOutNote(position.leftOut, false) ?? el('div', { class: 'row' }, el('p', { class: 'muted', text: 'No transactions for this asset.' }), remove),
          transactions.length ? leftOutNote(position.leftOut, true) ?? '' : ''))
    }, (error) => body.replaceChildren(pageError(errorText(error), load)))
  }
  load()
}
