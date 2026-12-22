// Entries that can throw the returns off, named above the figures with what
// to check (instruction.md 9.15). Nothing is shown when there are none.
import { el } from './dom.js'
import { request } from './http.js'
import { money, shortDate } from './money.js'

export interface EntryChecks {
  trades: Array<{ transactionId: number, assetId: number, symbol: string, type: 'buy' | 'sell', date: string, quantity: number, price: number, currency: string, low: number, high: number }>
  cash: Array<{ accountId: number, account: string, currency: string, from: string, to: string }>
}

const getEntryChecks = (account: number | null): Promise<EntryChecks> => request(`/api/portfolio/entry-checks${account ? `?account=${account}` : ''}`)
const confirmPrice = (id: number): Promise<unknown> => request(`/api/transactions/${id}/confirm-price`, { method: 'POST' })

export function tradeText(trade: EntryChecks['trades'][number]): string {
  const price = (value: number): string => money(value, trade.currency, { isPrice: true })
  return `${trade.type === 'buy' ? 'Buy' : 'Sale'} of ${trade.symbol} on ${shortDate(trade.date)} at ${price(trade.price)}: it closed between ${price(trade.low)} and ${price(trade.high)} around then. Check the date and the price.`
}

export function gapText(gap: EntryChecks['cash'][number]): string {
  return `${gap.account} (${gap.currency}) had less than no cash from ${shortDate(gap.from)} to ${shortDate(gap.to)}. A deposit is probably dated after what it paid for.`
}

// Fills in when the answer arrives.
export function entryChecksNote(account: number | null): HTMLElement {
  const holder = el('div', { class: 'entry-checks' })
  const load = (): void => {
    getEntryChecks(account).then(({ trades, cash }) => {
      if (!trades.length && !cash.length) {
        holder.replaceChildren()
        return
      }
      holder.replaceChildren(el('div', { class: 'message message--warning entry-checks__note', role: 'note' },
        el('strong', { text: 'Your returns may be off. Check these entries:' }),
        el('ul', {},
          ...trades.map((trade) => {
            const right = el('button', { type: 'button', class: 'entry-checks__link', text: 'It is right' })
            right.addEventListener('click', () => {
              right.disabled = true
              confirmPrice(trade.transactionId).then(load, () => { right.disabled = false })
            })
            return el('li', {}, el('span', { text: tradeText(trade) }), el('span', { class: 'entry-checks__actions' },
              el('a', { class: 'entry-checks__link', href: `/transactions?edit=${trade.transactionId}`, text: 'Edit' }), right))
          }),
          ...cash.map((gap) => el('li', {}, el('span', { text: gapText(gap) }), el('span', { class: 'entry-checks__actions' },
            el('a', { class: 'entry-checks__link', href: `/transactions?account=${gap.accountId}`, text: 'See its activity' })))))))
    }, () => holder.replaceChildren())
  }
  load()
  return holder
}
