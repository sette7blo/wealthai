// A fund's largest holdings on its page, as read from its fact sheet or
// typed: a list to look at and rows to edit. Holdings > How it's spread > Companies sees
// the fund through them. instruction.md 9.13.
import { el } from '../shared/dom.js'
import { iconButton } from '../shared/page-chrome.js'
import { percent } from '../shared/money.js'
import type { FundHolding } from '../shared/breakdown-api.js'
import { total } from './split.js'

export const MAX_HOLDINGS = 25

const coveredText = (rows: FundHolding[]): string =>
  `${rows.length === 1 ? 'This holding is' : `These ${rows.length} holdings are`} ${percent(total(rows) / 100)} of the fund. Companies, on Holdings, sees the fund through them; the rest stays as the fund.`

export function holdingsList(rows: FundHolding[]): HTMLElement {
  return el('div', { class: 'split-chart fund-holdings' },
    el('h3', { class: 'split-title', text: 'Largest holdings' }),
    el('table', { class: 'alloc-table' }, el('caption', { class: 'visually-hidden', text: 'Largest holdings' }),
      el('tbody', {}, ...rows.map((row) => el('tr', {},
        el('th', { scope: 'row' }, el('span', { class: 'fund-holding-name' }, row.name, row.symbol ? el('small', { class: 'muted', text: row.symbol }) : '')),
        el('td', { class: 'num', text: percent(row.weight / 100) }))))),
    el('p', { class: 'field-hint', text: coveredText(rows) }))
}

export function holdingsEditor(rows: FundHolding[]): { element: HTMLElement, read: () => FundHolding[] } {
  const body = el('tbody')
  const warning = el('p', { class: 'field-hint', role: 'status' })
  // A ticker the fact sheet gave stays with its row; there is no field for
  // it, as the name alone is enough to match a company.
  const read = (): FundHolding[] => [...body.querySelectorAll('tr')].map((tr) => ({
    name: (tr.querySelector('.split-name') as HTMLInputElement).value.trim(),
    symbol: tr.dataset.symbol || null,
    weight: Number((tr.querySelector('.split-weight') as HTMLInputElement).value)
  })).filter((row) => row.name && Number.isFinite(row.weight) && row.weight > 0)
  const add = el('button', { type: 'button', class: 'button button--small', text: 'Add a holding' })
  const check = (): void => {
    const sum = total(read())
    warning.textContent = sum > 101 ? `Adds up to ${sum}%, more than 100%: it cannot be saved like this.` : ''
    warning.classList.toggle('tone-loss', sum > 101)
    add.disabled = body.children.length >= MAX_HOLDINGS
  }
  const addRow = (row: FundHolding): void => {
    const name = el('input', { class: 'input split-name', type: 'text', maxlength: 80, placeholder: 'Company or fund', 'aria-label': 'Holding' })
    name.value = row.name
    const weight = el('input', { class: 'input split-weight', type: 'number', min: 0, max: 100, step: 'any', inputmode: 'decimal', 'aria-label': `Weight of ${row.name || 'the holding'}, percent` })
    weight.value = row.weight ? String(row.weight) : ''
    const remove = iconButton('close', `Remove ${row.name || 'holding'}`)
    const tr = el('tr', {},
      el('td', {}, name),
      el('td', { class: 'split-weight-cell' }, weight, el('span', { class: 'muted', text: '%' })),
      el('td', { class: 'split-remove' }, remove))
    if (row.symbol) tr.dataset.symbol = row.symbol
    remove.addEventListener('click', () => { tr.remove(); check() })
    weight.addEventListener('input', check)
    body.append(tr)
  }
  rows.forEach(addRow)
  add.addEventListener('click', () => { addRow({ name: '', symbol: null, weight: 0 }); check() })
  check()
  return {
    element: el('div', { class: 'split-editor-block' }, el('h3', { class: 'split-title', text: 'Largest holdings' }),
      el('table', { class: 'split-table' }, body), el('div', { class: 'row' }, add), warning),
    read
  }
}
