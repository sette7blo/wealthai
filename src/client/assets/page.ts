// One asset, in the owner's order: your position, why you own it, the
// business or the fund, its dividends, then its price, accounts and
// transactions. instruction.md 10.3.
import type { PageContext } from '../app/pages.js'
import { openTransactionSheet } from '../transactions/transaction-sheet.js'
import { transactionList } from '../transactions/transaction-list.js'
import { lineChart } from '../shared/charts.js'
import { assetMark } from '../shared/asset-mark.js'
import { el } from '../shared/dom.js'
import { money, quantity, shortDate } from '../shared/money.js'
import { amount } from '../shared/figures.js'
import { iconButton, pageHeading } from '../shared/page-chrome.js'
import { loadingRegion, pageError, skeleton } from '../shared/page-states.js'
import { ASSET_KINDS, deleteAsset, getAsset, getAssetPosition, getPrices, getProfile, listAccounts, listAssets, listTransactions, removePrice, updateAsset, type Asset } from '../shared/wealth-api.js'
import { getIncomeSummary } from '../shared/income-api.js'
import { listConversations, openAdviser } from '../shared/adviser-api.js'
import { errorText, openEditAsset, openSetMer, openSetPrice } from './asset-sheets.js'
import { dividendRecordSection } from './dividend-record.js'
import { decisionsSection } from './decisions.js'
import { announcementsSection } from './announcements.js'
import { limitsLine } from './limits.js'
import { ownerSections } from './owner.js'
import { positionPanel } from './position.js'
import { factSheetSection } from './fact-sheet.js'
import { openAssetShare } from './share-card.js'

// Years, not months: the price is the last thing an owner looks at.
const RANGES: Array<[string, string, number | null]> = [['1y', '1Y', 366], ['5y', '5Y', 1827], ['all', 'All', null]]
const SOURCES: Record<string, string> = { yahoo: 'Yahoo Finance', coingecko: 'CoinGecko', manual: 'Priced by hand' }

// How often Omaha was asked about this asset, opening those talks.
function adviserLine(assetId: number): HTMLElement {
  const holder = el('p', { class: 'asset-adviser' })
  const focus = { kind: 'asset' as const, id: assetId }
  listConversations(focus).then((list) => {
    if (!list.length) return
    const link = el('button', { type: 'button', class: 'asset-adviser__link', text: `Talked about with Omaha ${list.length === 1 ? 'once' : `${list.length} times`}` })
    link.addEventListener('click', () => openAdviser({ focus, list: true }))
    holder.append(link)
  }, () => {})
  return holder
}

// Where prices come from; for an asset with a source, each price set by
// hand, which wins over the fetched one for its day, with a way to remove it.
function priceSource(asset: Asset, setPrice: () => void, onRemoved: () => void): HTMLElement {
  const source = SOURCES[asset.provider] ?? asset.provider
  const set = el('button', { type: 'button', class: 'link-button', text: 'Set a price' })
  set.addEventListener('click', setPrice)
  const line = el('p', { class: 'field-hint asset-price-source' }, `Prices from ${source}. `, set)
  if (asset.provider === 'manual') return line
  getPrices(asset.id).then((prices) => {
    const yours = prices.filter((point) => point.source === 'manual')
    if (!yours.length) return
    const parts = yours.flatMap((point, i) => {
      const remove = el('button', { type: 'button', class: 'link-button', text: 'Remove', 'aria-label': `Remove your price of ${shortDate(point.date)}` })
      remove.addEventListener('click', () => {
        remove.disabled = true
        removePrice(asset.id, point.date).then(onRemoved, (error) => {
          remove.disabled = false
          window.alert(errorText(error))
        })
      })
      return [i ? '; ' : '', `${money(point.close, asset.currency, { isPrice: true })} on ${shortDate(point.date)} `, remove]
    })
    line.replaceChildren(`Prices from ${source}, except yours: `, ...parts, '. ', set)
  }, () => {})
  return line
}

// The price over 1, 5 years or all, opening on 5, and where it comes from.
function chartPanel(asset: Asset, source: HTMLElement): HTMLElement {
  const holder = el('div', {}, skeleton({ height: 220 }))
  const draw = (key: string): void => {
    for (const button of ranges.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.range === key))
    const days = RANGES.find(([id]) => id === key)?.[2] ?? null
    const from = days ? new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10) : undefined
    getPrices(asset.id, from).then((prices) => {
      holder.replaceChildren(lineChart(prices.map((point) => ({ date: point.date, value: point.close })), (value) => money(value, asset.currency, { isPrice: true }), `Price of ${asset.symbol}`))
    }, (error) => holder.replaceChildren(el('p', { class: 'field-error', text: errorText(error) })))
  }
  const ranges = el('div', { class: 'segmented', role: 'group', 'aria-label': 'Range' }, ...RANGES.map(([key, label]) => {
    const button = el('button', { type: 'button', 'data-range': key, text: label })
    button.addEventListener('click', () => draw(key))
    return button
  }))
  draw('5y')
  return el('section', { class: 'panel' },
    el('div', { class: 'panel-head' }, el('h2', { text: 'Price' }), ranges),
    holder,
    source,
    limitsLine(asset))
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
      // Watching keeps the asset on the watchlist, held or not.
      const watch = iconButton('star', asset.watched ? 'Stop watching' : 'Watch', { pressed: asset.watched })
      watch.classList.add('watch-button')
      watch.addEventListener('click', () => {
        updateAsset(asset.id, { watched: !asset.watched }).then(load, (error) => window.alert(errorText(error)))
      })
      // An image card of why you watch or own it, for a post.
      const share = iconButton('share', 'Share')
      share.addEventListener('click', () => openAssetShare(asset, (position.holding?.quantity ?? 0) > 0))
      const add = iconButton('plus', 'Add a transaction', { primary: true })
      add.addEventListener('click', () => sheet())
      const kind = ASSET_KINDS.find(([key]) => key === asset.kind)?.[1] ?? asset.kind
      heading.replaceChildren(pageHeading(context, { title: asset.symbol, eyebrow: `${kind} · ${asset.currency}`, back: !position.holding && asset.watched ? { href: '/watchlist', label: 'Watchlist' } : { href: '/holdings', label: 'Holdings' }, actions: [share, watch, edit, add] }))

      const holding = position.holding
      const paying = income?.holdings.find((row) => row.assetId === asset.id) ?? null
      const owner = ownerSections(asset, () => load(), { adviser: context.capabilities.adviser && profile.adviser, held: (holding?.quantity ?? 0) > 0, onSetMer: () => openSetMer(asset, load) })
      const fund = asset.kind === 'etf' || asset.kind === 'fund'
      const details = [asset.name, asset.isin, asset.country, asset.sector, asset.website].filter(Boolean).join(' · ')
      const remove = el('button', { type: 'button', class: 'button button--small button--danger', text: 'Delete asset' })
      remove.addEventListener('click', async () => {
        if (!window.confirm(`Delete ${asset.symbol}, its prices and your decisions about it?`)) return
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
        holding ? positionPanel(asset, holding, base, { yield: paying, onSetMer: () => openSetMer(asset, load) }) : '',
        owner.reasons,
        decisionsSection(asset, {
          adviser: context.capabilities.adviser && profile.adviser,
          onSetValue: owner.editValue,
          onRecord: (decision) => openTransactionSheet({
            accounts, assets: lookup.assets, baseCurrency: profile.baseCurrency, marketData: context.capabilities.marketData, onSaved: load,
            preset: { assetId: asset.id, type: 'buy', quantity: decision.quantity ?? undefined, decisionId: decision.id }
          })
        }),
        owner.business,
        owner.knows,
        fund ? factSheetSection(asset, { adviser: context.capabilities.adviser && profile.adviser, onMer: load }) : '',
        dividendRecordSection(asset.id, (due) => openTransactionSheet({
          accounts, assets: lookup.assets, baseCurrency: profile.baseCurrency, marketData: context.capabilities.marketData, onSaved: load,
          preset: { accountId: due.accountId, assetId: due.assetId, type: 'dividend', date: due.date, amount: due.amount, fee: due.withheld || undefined, currency: due.currency }
        })),
        announcementsSection(asset),
        chartPanel(asset, priceSource(asset, () => openSetPrice(asset, load), load)),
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
