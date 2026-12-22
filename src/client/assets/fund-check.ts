// A fund's check, where a stock has its checklist: the fee, whether the price
// held up while it paid, and the return against the benchmark's.
// instruction.md 9.17.
import { benchmarkName } from '../shared/benchmark-name.js'
import { checkBox } from '../shared/check-box.js'
import { el } from '../shared/dom.js'
import { percent, shortDate } from '../shared/money.js'
import type { FundCheck } from '../shared/owner-api.js'

const signed = (value: number): string => percent(value, { signed: true })

export function payoutText(payout: FundCheck['payout']): string {
  if (payout.passed === null) return payout.reason === 'short' ? 'Needs a year of prices' : 'It paid nothing'
  const undone = payout.undone ?? 0
  return `paid ${percent(payout.paid ?? 0)}, price ${signed(payout.priceChange ?? 0)}${undone <= 0 ? '' : undone >= 1 ? '; the fall undid all it paid' : `; the fall undid ${percent(undone)} of what it paid`}`
}

export function againstText(check: Pick<FundCheck, 'against'>): string {
  const { passed, reason, value, benchmark } = check.against
  if (reason === 'short') return 'Needs a year of prices'
  const own = `${percent(value ?? null)} a year`
  if (passed !== null) return `${own} vs ${percent(benchmark ?? null)}`
  return `${own}; ${reason === 'self' ? 'it is your benchmark' : reason === 'start' ? 'the benchmark has no price that far back' : 'no benchmark chosen'}`
}

export function fundCheckRows(check: FundCheck, setFee?: () => void): HTMLElement[] {
  const row = (passed: boolean | null, box: HTMLElement, label: string, ...figure: Array<Node | string>): HTMLElement =>
    el('li', { class: `check-row check-row--${passed === true ? 'pass' : passed === false ? 'fail' : 'unknown'}` }, box, el('span', { class: 'check-test', text: label }), el('span', { class: 'check-figure' }, ...figure))
  const set = el('button', { type: 'button', class: 'link-button', text: 'Set it' })
  if (setFee) set.addEventListener('click', setFee)
  const fee = el('li', { class: `check-row${check.mer === null ? ' check-row--unknown' : ''}` },
    check.mer === null ? checkBox(null) : el('span'),
    el('span', { class: 'check-test', text: 'Fee a year (MER)' }),
    el('span', { class: 'check-figure' }, check.mer === null ? 'Not known. ' : `${check.mer.toLocaleString(undefined, { maximumFractionDigits: 2 })}%, already in its price`, check.mer === null && setFee ? set : ''))
  const name = check.benchmark ? `the ${benchmarkName(check.benchmark)}` : 'your benchmark'
  return [
    el('div', { class: 'check-group' }, el('ul', {},
      fee,
      row(check.payout.passed, checkBox(check.payout.passed), 'Its price held up while it paid', payoutText(check.payout)),
      row(check.against.passed, checkBox(check.against.passed), `Did as well as ${name}`, againstText(check)))),
    el('p', { class: 'field-hint', text: `${check.from && check.to ? `From ${shortDate(check.from)} to ${shortDate(check.to)}, in the fund's currency, payouts reinvested, before tax. ` : ''}What a fund pays is not what it earns: anything it pays beyond that comes out of its price. A price also falls with its market, so read the two together.` })
  ]
}

export function fundCheckSection(check: FundCheck, setFee: () => void): HTMLElement {
  return el('section', { class: 'panel owner' },
    el('div', { class: 'panel-head' }, el('h2', { text: 'The fund' })),
    el('div', { class: 'owner-checklist' }, ...fundCheckRows(check, setFee)))
}
