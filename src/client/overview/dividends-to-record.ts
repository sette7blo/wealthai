// Dividends paid on units you held, by the market data, and not in your
// activity yet: on the Income tab, each to record with one tap or mark not
// received. instruction.md 10.8.
import type { PageContext } from '../app/pages.js'
import { el } from '../shared/dom.js'
import { money, shortDate } from '../shared/money.js'
import { dismissDividend, type DividendSuggestion } from '../shared/income-api.js'
import { listAssets, type Account } from '../shared/wealth-api.js'
import { openTransactionSheet } from '../transactions/transaction-sheet.js'

function suggestionRow(entry: DividendSuggestion, record: () => void, dismiss: () => void): HTMLElement {
  const recordButton = el('button', { type: 'button', class: 'button button--small button--accent', text: 'Record' })
  const dismissButton = el('button', { type: 'button', class: 'button button--small button--quiet', text: 'Not received' })
  recordButton.addEventListener('click', record)
  dismissButton.addEventListener('click', () => {
    dismissButton.disabled = true
    dismiss()
  })
  return el('li', { class: 'income-suggestion' },
    el('span', { class: 'asset-cell' },
      el('strong', { text: `${entry.symbol ?? 'Asset'} · ${entry.accountName}` }),
      el('small', { text: `${entry.payDate ? `Paid ${shortDate(entry.payDate)}` : `Ex-dividend ${shortDate(entry.exDate)}`} · ${entry.units.toLocaleString(undefined, { maximumFractionDigits: 6 })} units` }),
      entry.estimated ? el('small', { text: 'Estimated from the home listing' }) : ''),
    el('span', { class: 'num', text: `${entry.estimated ? 'About ' : ''}${money(entry.amount, entry.currency)}` }),
    el('span', { class: 'income-suggestion-actions' }, recordButton, dismissButton))
}

// onChange: after a dividend is recorded or marked not received.
export function toRecordPanel(context: PageContext, suggestions: DividendSuggestion[], options: { accounts: Account[], baseCurrency: string, onChange: () => void }): HTMLElement | '' {
  if (!suggestions.length) return ''
  const record = (entry: DividendSuggestion): void => {
    listAssets().then((assets) => openTransactionSheet({
      accounts: options.accounts,
      assets: new Map(assets.map((asset) => [asset.id, asset])),
      baseCurrency: options.baseCurrency,
      marketData: context.capabilities.marketData,
      preset: { accountId: entry.accountId, assetId: entry.assetId, type: 'dividend', date: entry.date, amount: entry.amount, fee: entry.withheld || undefined, currency: entry.currency },
      onSaved: options.onChange
    }), () => {})
  }
  return el('section', { class: 'panel income-suggestions' },
    el('h2', { text: 'Dividends to record' }),
    el('p', { class: 'field-hint', text: 'Paid on units you held, by the market data, and not in your activity yet. Record fills in the amount before tax: type what you received and the tax withheld is worked out.' }),
    el('ul', {}, ...suggestions.map((entry) => suggestionRow(entry, () => record(entry), () => {
      dismissDividend({ accountId: entry.accountId, assetId: entry.assetId, exDate: entry.exDate }).then(options.onChange, options.onChange)
    }))))
}
