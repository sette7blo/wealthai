// Your position in one asset, in lines that add up as the Overview's return
// does: the value, then the price change on what you hold, gains from selling
// and dividends received, each only when there is one, and their total. The
// yield and a fund's MER follow as quiet lines. instruction.md 10.3.
import { el } from '../shared/dom.js'
import { amount, infoButton } from '../shared/figures.js'
import { money, percent, quantity } from '../shared/money.js'
import type { Asset, Holding } from '../shared/wealth-api.js'

const INFO = 'The value is your units at the last price. The lines under it add up to what this holding has made you: the price change on the units you still hold, gains and losses from units you sold (after fees), and the dividends you recorded, after tax withheld.'

export interface PositionLine { label: string, value: number, note?: string }

// The lines worth showing: the price change while units are held, the others
// only when they are not zero.
export function positionLines(holding: Holding, base: string): PositionLine[] {
  const open = holding.quantity > 0
  const lines: PositionLine[] = []
  if (open) {
    const pctOnCost = holding.costBase ? (holding.unrealizedBase ?? 0) / holding.costBase : null
    lines.push({ label: 'Price change on what you hold', value: holding.unrealizedBase ?? 0, note: pctOnCost === null ? undefined : `${percent(pctOnCost, { signed: true })} on the ${money(holding.costBase, base)} it cost` })
  }
  if (Math.abs(holding.realizedBase ?? 0) >= 0.005) lines.push({ label: 'Gains from selling, less fees', value: holding.realizedBase ?? 0 })
  if ((holding.dividendsBase ?? 0) >= 0.005) lines.push({ label: 'Dividends received', value: holding.dividendsBase ?? 0, note: 'after tax withheld' })
  return lines
}

export interface PositionExtras {
  yield: { yield: number | null, yieldOnCost: number | null } | null
  onSetMer: () => void
}

export function positionPanel(asset: Asset, holding: Holding, base: string, extras: PositionExtras): HTMLElement {
  const open = holding.quantity > 0
  const lines = positionLines(holding, base)
  const total = lines.reduce((sum, line) => sum + line.value, 0)
  const row = (line: PositionLine): HTMLElement => el('li', {},
    el('span', { class: 'return-label' }, line.label, line.note ? el('small', { text: line.note }) : ''),
    amount(line.value, base, { signed: true, toned: true }))
  const price = holding.price === null ? '' : `${quantity(holding.quantity)} units at ${money(holding.price, asset.currency, { isPrice: true })}`
  const quiet: Array<HTMLElement | ''> = [
    extras.yield && extras.yield.yield !== null
      ? el('p', {}, 'Dividend yield ', el('strong', { class: 'num', text: percent(extras.yield.yield) }),
        extras.yield.yieldOnCost !== null ? `, ${percent(extras.yield.yieldOnCost)} on your cost` : '', '.')
      : '',
    asset.kind === 'etf' || asset.kind === 'fund' ? merLine(asset, open ? holding.valueBase : null, base, extras.onSetMer) : ''
  ]
  return el('section', { class: 'panel position', 'aria-label': 'Your position' },
    el('h2', {}, 'Your position ', infoButton('Your position', INFO)),
    el('div', { class: 'position-value' },
      amount(open ? holding.valueBase : 0, base),
      el('p', { class: 'muted' }, open ? price : 'Sold out',
        open && holding.averagePrice ? `, average cost ${money(holding.averagePrice, asset.currency, { isPrice: true })}` : '')),
    lines.length ? el('ul', { class: 'return-lines' }, ...lines.map(row)) : '',
    lines.length > 1 ? el('p', { class: 'return-total' }, el('span', { text: 'Made on it so far' }), amount(total, base, { signed: true, toned: true })) : '',
    quiet.some(Boolean) ? el('div', { class: 'return-costs' }, ...quiet) : '')
}

// A fund's yearly fee: what it takes a year on what you hold, already inside
// the price; or a way to add it.
function merLine(asset: Asset, valueBase: number | null, base: string, edit: () => void): HTMLElement {
  const button = el('button', { type: 'button', class: 'link-button', text: asset.mer === null ? 'Add it' : 'Change' })
  button.addEventListener('click', edit)
  if (asset.mer === null) return el('p', {}, 'Fund fee (MER) not set yet. ', button)
  const yearly = valueBase !== null ? valueBase * asset.mer / 100 : null
  return el('p', {}, 'Fund fee (MER) ',
    el('strong', { class: 'num', text: `${asset.mer.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%` }),
    yearly === null ? '' : `, about ${money(yearly, base)} a year, already in the price`, '. ', button)
}
