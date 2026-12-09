// Your businesses: the stocks held seen as one company, Buffett's
// look-through view. Facts only, no score. Hidden without figures.
// instruction.md 10.1.
import { el } from '../shared/dom.js'
import { amount, pct, statTile } from '../shared/figures.js'
import { money, percent } from '../shared/money.js'
import { getLookThrough } from '../shared/owner-api.js'

export function businessesPanel(account: number | null): HTMLElement {
  const panel = el('section', { class: 'panel overview-businesses', hidden: true })
  getLookThrough(account).then((look) => {
    if (!look.holdings.length) return
    const c = look.currency
    const ratio = (value: number | null): HTMLElement => el('span', { class: 'num', text: value === null ? '-' : `${value.toFixed(2)}` })
    panel.hidden = false
    panel.replaceChildren(
      el('div', { class: 'panel-head' }, el('h2', { text: 'Your businesses' })),
      el('div', { class: 'stat-grid' },
        statTile('Earnings you own', amount(look.earningsBase, c), `a year, on ${money(look.valueBase, c)} of stocks`,
          'Your share of the companies\' yearly profits, paid out or not: units held times earnings per share, from Nasdaq and TMX. Buffett\'s look-through earnings.'),
        statTile('Earnings yield', pct(look.earningsYield), 'on today\'s price',
          'The earnings you own over what the stocks are worth today: the return the businesses make for you at this price, before any growth. The inverse of the price to earnings ratio.'),
        statTile('Kept by the companies', pct(look.kept), look.dividendsBase === null ? 'paid out or kept' : `${money(look.dividendsBase, c)} paid out in a year`,
          'The part of the earnings not paid as dividends over the last 12 months. The companies reinvest it on your behalf; it is worth what they earn on it.'),
        statTile('Return on equity', pct(look.returnOnEquity), 'weighted by value',
          'Profit over the shareholders\' money in the business, averaged over your stocks by their value. A high and steady figure is what Buffett looks for.'),
        statTile('Debt to equity', ratio(look.debtToEquity), 'weighted by value',
          'Borrowings over the shareholders\' money, averaged over your stocks by their value. Lower means the businesses depend less on lenders. Insurers and banks carry more by nature.')),
      look.covered !== null && look.covered < 0.995
        ? el('p', { class: 'field-hint', text: `For ${percent(look.covered)} of your stocks by value: the others have no figures yet.` })
        : '')
  }, () => {})
  return panel
}
