// Your businesses: the stocks held seen as one company, Buffett's look-through
// view laid out as in his letters: the total, then each company's part of it,
// then what is not counted. Facts only, no score. Hidden without figures.
// instruction.md 10.1. Each company's own figures are on its page.
import { el } from '../shared/dom.js'
import { amount, infoButton, pct } from '../shared/figures.js'
import { money, percent } from '../shared/money.js'
import { getLookThrough, type LookThrough } from '../shared/owner-api.js'

const EXPLAIN = 'Your share of the companies\' yearly profits, paid out or not: units held times earnings per share, from Nasdaq and TMX. Buffett\'s look-through earnings. The yield is those earnings over what the stocks are worth today, the return the businesses make for you at this price before any growth. What they keep, they reinvest on your behalf; it is worth what they earn on it.'

function headline(look: LookThrough): HTMLElement {
  const c = look.currency
  const kept = look.kept !== null
    ? `${percent(look.kept)} kept by the companies`
    : look.dividendsBase ? `${money(look.dividendsBase, c)} paid out in a year` : ''
  return el('div', { class: 'businesses-headline' },
    el('p', { class: 'businesses-total' }, amount(look.earningsBase, c, { toned: look.earningsBase < 0 }), el('span', { class: 'muted', text: ' a year' })),
    el('p', { class: 'businesses-facts' },
      el('span', {}, pct(look.earningsYield, { toned: (look.earningsYield ?? 0) < 0 }), el('span', { class: 'muted', text: ' on today\'s price' })),
      kept ? el('span', { class: 'muted', text: kept }) : ''))
}

function table(look: LookThrough): HTMLElement {
  const c = look.currency
  const rows = look.holdings.map((row) => el('tr', {},
    el('th', { scope: 'row' }, el('a', { href: `/assets/${row.assetId}`, text: row.symbol })),
    el('td', {}, amount(row.earningsBase, c, { toned: row.earningsBase < 0 })),
    el('td', {}, pct(row.earningsYield, { toned: (row.earningsYield ?? 0) < 0 }))))
  return el('table', { class: 'data-table businesses-table' },
    el('thead', {}, el('tr', {},
      el('th', { scope: 'col', text: 'Company' }),
      el('th', { scope: 'col', text: 'Your share of earnings' }),
      el('th', { scope: 'col', text: 'Yield' }))),
    el('tbody', {}, ...rows),
    rows.length > 1
      ? el('tfoot', {}, el('tr', {},
        el('th', { scope: 'row', text: 'Total' }),
        el('td', {}, amount(look.earningsBase, c, { toned: look.earningsBase < 0 })),
        el('td', {}, pct(look.earningsYield, { toned: (look.earningsYield ?? 0) < 0 }))))
      : '')
}

// What is held but left out, by name, so the total reads for what it is.
function uncounted(look: LookThrough): HTMLElement | '' {
  if (!look.uncounted.length) return ''
  const parts = look.uncounted.flatMap((entry, index) => [
    index ? '; ' : '',
    el('a', { href: `/assets/${entry.assetId}`, text: entry.symbol }),
    entry.reason === 'fund' ? ', a fund' : ', no figures yet'])
  return el('p', { class: 'field-hint' }, 'Not counted: ', ...parts, '.')
}

export function businessesPanel(account: number | null): HTMLElement {
  const panel = el('section', { class: 'panel overview-businesses', hidden: true })
  getLookThrough(account).then((look) => {
    if (!look.holdings.length) return
    panel.hidden = false
    panel.replaceChildren(
      el('div', { class: 'panel-head' }, el('h2', { text: 'Your businesses' }), infoButton('your businesses', EXPLAIN)),
      headline(look),
      table(look),
      uncounted(look))
  }, () => {})
  return panel
}
