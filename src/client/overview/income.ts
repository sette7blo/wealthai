// Income on the Overview, in a line: the next 12 months, the yield and the
// next payment; and dividends paid but not recorded, to record with one tap
// or dismiss. The Income tab has the rest. Hidden when nothing held pays.
// instruction.md 10.1.
import type { PageContext } from '../app/pages.js'
import { el } from '../shared/dom.js'
import { money, percent, shortDate } from '../shared/money.js'
import { dismissDividend, getDividendSuggestions, getIncomeSummary, type DividendSuggestion, type IncomeSummary } from '../shared/income-api.js'
import { listAssets, type Account } from '../shared/wealth-api.js'
import { openTransactionSheet } from '../transactions/transaction-sheet.js'

export function nextPayment(summary: IncomeSummary): IncomeSummary['holdings'][number] | null {
  const when = (row: IncomeSummary['holdings'][number]): string => row.next?.payDate ?? row.next?.exDate ?? '9999'
  return summary.holdings.filter((row) => row.next).sort((a, b) => when(a).localeCompare(when(b)))[0] ?? null
}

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
      el('small', { text: `${entry.payDate ? `Paid ${shortDate(entry.payDate)}` : `Ex-dividend ${shortDate(entry.exDate)}`} · ${entry.units.toLocaleString(undefined, { maximumFractionDigits: 6 })} units` })),
    el('span', { class: 'num', text: money(entry.amount, entry.currency) }),
    el('span', { class: 'income-suggestion-actions' }, recordButton, dismissButton))
}

export function incomePanel(context: PageContext, options: { account: number | null, accounts: Account[], baseCurrency: string }): HTMLElement {
  const panel = el('section', { class: 'panel overview-income', hidden: true })
  const load = (): void => {
    Promise.all([getIncomeSummary(options.account), getDividendSuggestions(options.account)]).then(([summary, suggestions]) => {
      if (!summary.holdings.length && !suggestions.length) {
        panel.hidden = true
        return
      }
      const c = summary.currency
      const next = nextPayment(summary)
      const record = (entry: DividendSuggestion): void => {
        listAssets().then((assets) => openTransactionSheet({
          accounts: options.accounts,
          assets: new Map(assets.map((asset) => [asset.id, asset])),
          baseCurrency: options.baseCurrency,
          marketData: context.capabilities.marketData,
          preset: { accountId: entry.accountId, assetId: entry.assetId, type: 'dividend', date: entry.date, amount: entry.amount, fee: entry.withheld || undefined, currency: entry.currency },
          onSaved: load
        }), () => {})
      }
      panel.hidden = false
      panel.replaceChildren(
        el('div', { class: 'panel-head' }, el('h2', { text: 'Income' }), el('a', { class: 'button button--small button--quiet', href: options.account ? `/income?account=${options.account}` : '/income', text: 'Calendar' })),
        el('p', { class: 'overview-income-line' },
          el('span', {}, el('strong', { class: 'num', text: money(summary.forwardBase, c) }), ' expected in the next 12 months'),
          summary.yield === null ? '' : el('span', {}, el('strong', { class: 'num', text: percent(summary.yield) }), ' yield'),
          next?.next ? el('span', {}, 'next ', el('strong', { text: next.symbol }), ` ${shortDate(next.next.payDate ?? next.next.exDate)}${next.next.estimated ? ' (estimated)' : ''}, `, el('strong', { class: 'num', text: money(next.next.amount, next.currency) })) : ''),
        suggestions.length
          ? el('div', { class: 'income-suggestions' },
            el('h3', { text: 'Dividends to record' }),
            el('p', { class: 'field-hint', text: 'Paid on units you held, by the market data, and not in your activity yet. Check the amount against your broker before saving.' }),
            el('ul', {}, ...suggestions.map((entry) => suggestionRow(entry, () => record(entry), () => {
              dismissDividend({ accountId: entry.accountId, assetId: entry.assetId, exDate: entry.exDate }).then(load, load)
            }))))
          : '')
    }, () => { panel.hidden = true })
  }
  load()
  return panel
}
