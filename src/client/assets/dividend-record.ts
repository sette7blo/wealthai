// An asset's dividend record and coming dates, held or watched: how often it
// pays, the next ex-date and results, each year's dividends per unit, and
// each past dividend with whether you recorded it. instruction.md 10.3.
import { el } from '../shared/dom.js'
import { statTile } from '../shared/figures.js'
import { getDividendRecord, type DividendRecord, type OwedDividend } from '../shared/income-api.js'
import { money, percent, quantity, shortDate } from '../shared/money.js'

const SHOWN = 8
const RHYTHM: Record<number, string> = { 1: 'Once a year', 2: 'Twice a year', 4: 'Quarterly', 12: 'Monthly' }
const STATUS: Record<string, string> = { recorded: 'Recorded', dismissed: 'Marked not received', 'not-held': 'Not held', coming: 'Payment coming' }

function yearsTable(record: DividendRecord): HTMLElement {
  const c = record.currency ?? ''
  const full = record.years.filter((year) => !year.partial)
  return el('table', { class: 'data-table record-years' },
    el('thead', {}, el('tr', {}, el('th', { scope: 'col', text: 'Year' }), el('th', { scope: 'col', text: 'Per unit' }), el('th', { scope: 'col', text: 'Payments' }), el('th', { scope: 'col', text: 'Change' }))),
    el('tbody', {}, ...record.years.map((year) => {
      const before = full.find((entry) => entry.year === year.year - 1)
      const change = !year.partial && before && before.perUnit > 0 ? year.perUnit / before.perUnit - 1 : null
      return el('tr', {},
        el('th', { scope: 'row', text: year.partial ? `${year.year} so far` : String(year.year) }),
        el('td', { class: 'num', text: money(year.perUnit, c, { isPrice: true }) }),
        el('td', { class: 'num', text: String(year.payments) }),
        el('td', { class: `num${change === null ? '' : change >= 0 ? ' tone-gain' : ' tone-loss'}`, text: change === null ? '' : percent(change, { signed: true }) }))
    })))
}

function pastTable(record: DividendRecord, onRecord: (due: OwedDividend) => void): HTMLElement {
  const rows = record.past.map((entry) => {
    const status = entry.status === 'owed'
      ? el('span', { class: 'record-owed' }, ...entry.owed.map((due) => {
        const button = el('button', { type: 'button', class: 'button button--small', text: `Record ${money(due.amount, due.currency)}` })
        button.addEventListener('click', () => onRecord(due))
        return button
      }))
      : el('span', { class: 'muted', text: STATUS[entry.status] })
    return el('tr', {},
      el('td', { text: shortDate(entry.exDate) }),
      el('td', { class: 'col-wide', text: entry.payDate ? shortDate(entry.payDate) : '' }),
      el('td', { class: 'num', text: money(entry.perUnit, entry.currency, { isPrice: true }) }),
      el('td', { class: 'num col-wide', text: entry.units > 0 ? quantity(entry.units) : '' }),
      el('td', {}, status))
  })
  const body = el('tbody', {}, ...rows.slice(0, SHOWN))
  const table = el('table', { class: 'data-table record-past' },
    el('thead', {}, el('tr', {},
      el('th', { scope: 'col', text: 'Ex-date' }), el('th', { scope: 'col', class: 'col-wide', text: 'Paid' }),
      el('th', { scope: 'col', text: 'Per unit' }), el('th', { scope: 'col', class: 'col-wide', text: 'Your units' }), el('th', { scope: 'col', text: '' }))),
    body)
  if (rows.length <= SHOWN) return table
  const more = el('button', { type: 'button', class: 'button button--small button--quiet', text: `Show all ${rows.length}` })
  more.addEventListener('click', () => { body.replaceChildren(...rows); more.remove() })
  return el('div', { class: 'stack' }, table, more)
}

export function dividendRecordSection(assetId: number, onRecord: (due: OwedDividend) => void): HTMLElement {
  const section = el('section', { class: 'panel record', hidden: true })
  getDividendRecord(assetId).then((record) => {
    if (!record.past.length && !record.coming.length && !record.earnings.length) return
    const next = record.coming[0] ?? null
    const nextResults = record.earnings[0] ?? null
    section.replaceChildren(
      el('div', { class: 'panel-head' }, el('h2', { text: 'Dividends and dates' })),
      el('div', { class: 'stat-grid' },
        statTile('Pays', el('span', { text: record.perYear ? RHYTHM[record.perYear] ?? `${record.perYear} times a year` : 'No regular rhythm' }),
          record.years.find((year) => !year.partial) ? `${money(record.years.find((year) => !year.partial)!.perUnit, record.currency ?? '', { isPrice: true })} per unit last full year` : null,
          'How often the company pays, from its last three years of dividends. A company that has not paid for one and a half of its usual gaps counts as stopped.'),
        statTile('Next ex-date', el('span', { text: next ? shortDate(next.exDate) : 'None expected' }),
          next ? `${money(next.perUnit, next.currency, { isPrice: true })} per unit${next.estimated ? ', estimated' : ''}` : null,
          'Units held the day before the ex-date earn the dividend. Estimated means not announced yet: the date and amount follow the last payments.'),
        statTile('Next results', el('span', { text: nextResults ? shortDate(nextResults) : 'Not yet' }), null,
          'The next earnings announcement, from TMX for Toronto listings and Nasdaq\'s calendar for US ones (about four weeks ahead).')),
      record.years.length ? el('div', { class: 'owner-scroll' }, yearsTable(record)) : '',
      record.past.length ? el('h3', { class: 'record-title', text: 'Last five years' }) : '',
      record.past.length ? pastTable(record, onRecord) : '')
    section.hidden = false
  }, () => {})
  return section
}
