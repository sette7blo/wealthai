// Transactions as rows, newest first, grouped by month. Used by Activity and
// by the asset page.
import { assetMark } from '../shared/asset-mark.js'
import { el } from '../shared/dom.js'
import { money, quantity } from '../shared/money.js'
import { TYPE_LABELS, type Account, type Asset, type Transaction } from '../shared/wealth-api.js'

const OUT = new Set(['buy', 'withdrawal', 'fee', 'transfer_out'])

export function describe(t: Transaction, asset: Asset | undefined): { title: string, detail: string, total: string } {
  const symbol = asset?.symbol ?? ''
  switch (t.type) {
    case 'buy':
    case 'sell':
    case 'transfer_in':
    case 'transfer_out':
    case 'reward': {
      const total = t.type === 'buy' ? t.quantity * t.price + t.fee : t.type === 'sell' ? t.quantity * t.price - t.fee : t.quantity * t.price
      return {
        title: `${TYPE_LABELS[t.type]} ${symbol}`,
        detail: `${quantity(t.quantity)} at ${money(t.price, t.currency, { isPrice: true })}${t.fee ? ` · fee ${money(t.fee, t.currency)}` : ''}`,
        total: t.price ? money(OUT.has(t.type) ? -total : total, t.currency, { signed: !OUT.has(t.type) }) : ''
      }
    }
    case 'split':
      return { title: `Split ${symbol}`, detail: `${t.quantity} for 1`, total: '' }
    default:
      return {
        title: `${TYPE_LABELS[t.type]}${symbol ? ` ${symbol}` : ''}`,
        detail: t.fee ? `${money(t.fee, t.currency)} withheld` : '',
        total: money(OUT.has(t.type) ? -(t.amount - t.fee) : t.amount - t.fee, t.currency, { signed: !OUT.has(t.type) })
      }
  }
}

// The day alone: the month heading above already gives the month and year.
function dayLabel(date: string): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' })
}

function monthLabel(date: string): string {
  const value = new Date(`${date.slice(0, 7)}-15T12:00:00Z`)
  return value.toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' })
}

export function transactionList(transactions: Transaction[], lookup: { accounts: Map<number, Account>, assets: Map<number, Asset> }, onOpen: (t: Transaction) => void, options: { showAccount?: boolean } = {}): HTMLElement {
  const groups = new Map<string, Transaction[]>()
  for (const t of transactions) {
    const key = t.date.slice(0, 7)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(t)
  }
  return el('div', { class: 'tx-groups' }, ...[...groups].map(([month, rows]) => el('section', { class: 'tx-group' },
    el('h2', { class: 'tx-month', text: monthLabel(`${month}-01`) }),
    el('ul', { class: 'tx-list' }, ...rows.map((t) => {
      const asset = t.assetId ? lookup.assets.get(t.assetId) : undefined
      const text = describe(t, asset)
      const meta = [dayLabel(t.date), options.showAccount === false ? '' : lookup.accounts.get(t.accountId)?.name ?? '', t.imported ? 'imported' : ''].filter(Boolean).join(' · ')
      const button = el('button', { type: 'button', class: 'tx-row' },
        asset ? assetMark(asset) : el('span', { class: `tx-type tx-type--${t.type}`, text: TYPE_LABELS[t.type].slice(0, 1) }),
        el('span', { class: 'tx-copy' }, el('strong', { text: text.title }), el('small', { text: [text.detail, meta].filter(Boolean).join(' · ') }), t.note ? el('small', { class: 'tx-note', text: t.note }) : null),
        el('span', { class: 'tx-total num', text: text.total }))
      button.addEventListener('click', () => onOpen(t))
      return el('li', {}, button)
    })))))
}
