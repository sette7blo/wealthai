// Income on the Overview, in plain lines: the cash paid to you in the last 12
// months first, then the next 12 months at today's yield and the next
// payment; a line names the dividends waiting to be recorded on the Income
// tab. Hidden when nothing pays. instruction.md 10.1.
import { el } from '../shared/dom.js'
import { money, percent, shortDate } from '../shared/money.js'
import { getDividendSuggestions, getIncomeSummary, type IncomeSummary } from '../shared/income-api.js'

export function nextPayment(summary: IncomeSummary): IncomeSummary['holdings'][number] | null {
  const when = (row: IncomeSummary['holdings'][number]): string => row.next?.payDate ?? row.next?.exDate ?? '9999'
  return summary.holdings.filter((row) => row.next).sort((a, b) => when(a).localeCompare(when(b)))[0] ?? null
}

export function incomePanel(options: { account: number | null }): HTMLElement {
  const panel = el('section', { class: 'panel overview-income', hidden: true })
  const href = options.account ? `/income?account=${options.account}` : '/income'
  Promise.all([getIncomeSummary(options.account), getDividendSuggestions(options.account)]).then(([summary, suggestions]) => {
    const received = summary.receivedBase ?? 0
    if (!summary.holdings.length && !suggestions.length && received <= 0) return
    const c = summary.currency
    const next = nextPayment(summary)
    const line = (...parts: Array<Node | string>): HTMLElement => el('p', { class: 'overview-income-line' }, ...parts)
    panel.replaceChildren(
      el('div', { class: 'panel-head' }, el('h2', { text: 'Income' }), el('a', { class: 'button button--small button--quiet', href, text: 'All income' })),
      received > 0 ? line(el('strong', { class: 'num', text: money(received, c) }), ' paid to you in the last 12 months') : '',
      summary.forwardBase
        ? line('About ', el('strong', { class: 'num', text: money(summary.forwardBase, c) }), ' expected in the next 12',
          summary.yield === null ? '' : `, a ${percent(summary.yield)} yield at today's prices`)
        : '',
      next?.next
        ? line('Next: ', el('strong', { text: next.symbol }), `, ${shortDate(next.next.payDate ?? next.next.exDate)}, ${next.next.estimated ? 'about ' : ''}`, el('strong', { class: 'num', text: money(next.next.amount, next.currency) }))
        : '',
      suggestions.length
        ? el('a', { class: 'overview-income-todo', href, text: suggestions.length === 1 ? '1 dividend to record' : `${suggestions.length} dividends to record` })
        : '')
    panel.hidden = false
  }, () => {})
  return panel
}
