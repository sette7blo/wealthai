// Where the total return came from, in lines that add up to the figure on the
// value card: the price change on what you hold, gains from selling, and the
// dividends and interest received. Then the costs: fees and tax withheld,
// already in those lines, and the funds' MER, already in their prices.
// instruction.md 10.1.
import { el } from '../shared/dom.js'
import { amount, infoButton } from '../shared/figures.js'
import { money, percent } from '../shared/money.js'
import type { Summary } from '../shared/wealth-api.js'

const INFO = 'The total return is these three lines together, the same figure as on the value card. Fees on trades are in what you paid and what you got for a sale; account fees come off the gains from selling; tax withheld comes off the dividends. A fund\'s MER is taken inside its price every day: it is in the price change already, shown here only so you see it.'

// A fund's yearly MER on today's value; the funds held without one, by name.
export function fundFees(holdings: Summary['holdings']): { yearly: number, missing: string[] } {
  let yearly = 0
  const missing: string[] = []
  for (const holding of holdings) {
    if (holding.asset.kind !== 'etf' && holding.asset.kind !== 'fund') continue
    if (holding.asset.mer === null || holding.asset.mer === undefined) missing.push(holding.asset.symbol)
    else yearly += (holding.valueBase ?? 0) * holding.asset.mer / 100
  }
  return { yearly, missing }
}

export function returnPanel(data: Summary): HTMLElement {
  const { summary: s, currency: c } = data
  const fees = s.feesBase - s.withheldBase
  const funds = fundFees(data.holdings)
  const heldFunds = data.holdings.some((holding) => holding.asset.kind === 'etf' || holding.asset.kind === 'fund')
  const line = (label: string, value: HTMLElement, note?: string): HTMLElement => el('li', {},
    el('span', { class: 'return-label' }, label, note ? el('small', { text: note }) : ''), value)
  return el('section', { class: 'panel overview-breakdown' },
    el('div', { class: 'panel-head' },
      el('h2', {}, 'Your return ', infoButton('Your return', INFO)),
      el('a', { class: 'button button--small button--quiet', href: '/results', text: 'By period' })),
    el('ul', { class: 'return-lines' },
      line('Price change on what you hold', amount(s.unrealizedBase, c, { signed: true, toned: true }),
        s.costBase > 0 ? `${percent(s.unrealizedPct, { signed: true })} on the ${money(s.costBase, c)} it cost` : undefined),
      line('Gains from selling, less fees', amount(s.realizedBase, c, { signed: true, toned: true })),
      line('Dividends and interest received', amount(s.dividendsBase + s.incomeBase, c, { signed: true, toned: true }))),
    el('p', { class: 'return-total' }, el('span', { text: 'Total return' }), amount(s.totalReturnBase, c, { signed: true, toned: true })),
    el('div', { class: 'return-costs' },
      el('p', {}, 'Costs along the way: ', el('strong', { class: 'num', text: money(fees, c) }), ' in fees',
        s.costBase > 0 ? ` (${percent(fees / s.costBase)} of what you hold cost)` : '',
        ', ', el('strong', { class: 'num', text: money(s.withheldBase, c) }), ' in tax withheld at the source.'),
      heldFunds
        ? el('p', {}, 'Fund fees (MER): ',
          funds.missing.length && funds.yearly === 0
            ? 'not known yet'
            : el('span', {}, 'about ', el('strong', { class: 'num', text: money(funds.yearly, c) }), ' a year, already inside the funds\' prices'),
          funds.missing.length ? `. No MER yet for ${funds.missing.join(', ')}; add it on the fund's page.` : '.')
        : ''))
}
