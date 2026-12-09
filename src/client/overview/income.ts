// Income on the Overview: the next 12 months, the last 12 months, the yield,
// the next payment, the earnings owned with the share the companies keep, and
// dividends paid but not recorded, to record with one tap or dismiss. Hidden
// when nothing held pays or earns. instruction.md 10.1.
import type { PageContext } from '../app/pages.js'
import { el } from '../shared/dom.js'
import { amount, statTile } from '../shared/figures.js'
import { money, percent, shortDate } from '../shared/money.js'
import { dismissDividend, getDividendSuggestions, getIncomeSummary, type DividendSuggestion, type IncomeSummary } from '../shared/income-api.js'
import { getLookThrough, type LookThrough } from '../shared/owner-api.js'
import { listAssets, type Account } from '../shared/wealth-api.js'
import { openTransactionSheet } from '../transactions/transaction-sheet.js'

export function nextPayment(summary: IncomeSummary): IncomeSummary['holdings'][number] | null {
  const when = (row: IncomeSummary['holdings'][number]): string => row.next?.payDate ?? row.next?.exDate ?? '9999'
  return summary.holdings.filter((row) => row.next).sort((a, b) => when(a).localeCompare(when(b)))[0] ?? null
}

// Buffett's look-through earnings: the profits owned, paid out or not.
function earningsTile(look: LookThrough, dividends: number | null): HTMLElement {
  const kept = dividends !== null && look.earningsBase > 0 ? 1 - dividends / look.earningsBase : null
  const sub = kept === null ? 'paid out or not' : `${percent(Math.max(0, kept))} kept by the companies`
  const partly = look.covered !== null && look.covered < 0.995 ? `, for ${percent(look.covered)} of your stocks` : ''
  return statTile('Earnings you own', amount(look.earningsBase, look.currency), `${sub}${partly}`,
    'Your share of the companies\' yearly profits: units held times earnings per share, from Nasdaq and TMX. Buffett\'s look-through earnings. The part not paid to you as dividends is kept and reinvested by the companies on your behalf.')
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
    const noLook: LookThrough = { currency: '', earningsBase: 0, covered: null, holdings: [] }
    Promise.all([getIncomeSummary(options.account), getDividendSuggestions(options.account), getLookThrough(options.account).catch(() => noLook)]).then(([summary, suggestions, look]) => {
      if (!summary.holdings.length && !suggestions.length && !look.holdings.length) {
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
        el('div', { class: 'stat-grid' },
          statTile('Next 12 months', amount(summary.forwardBase, c), summary.yield === null ? 'expected dividends' : `${percent(summary.yield)} yield`,
            'Dividends to expect over the next year: each holding\'s usual payments times the units you hold now, at today\'s exchange rates. The yield is that income over the value of everything you hold.'),
          statTile('Last 12 months', amount(summary.receivedBase, c), 'received, after withholding',
            'Dividends you recorded over the last year, after tax withheld at the source.'),
          look.holdings.length ? earningsTile(look, summary.forwardBase) : '',
          statTile('Next payment', next?.next ? el('span', { text: next.symbol }) : el('span', { class: 'muted', text: 'None expected' }),
            next?.next ? `${shortDate(next.next.payDate ?? next.next.exDate)}${next.next.estimated ? ' (estimated)' : ''} · ${money(next.next.amount, next.currency)}` : null,
            'The next dividend due to you. Estimated means the company has not announced it yet: the date and amount follow its past payments.')),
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
