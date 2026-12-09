import { el } from './dom.js'
import { money, percent, tone, type MoneyOptions } from './money.js'

// An amount in a span; results (signed) also wear gain or loss.
export function amount(value: number | null | undefined, currency: string, options: MoneyOptions & { toned?: boolean } = {}): HTMLElement {
  const toneClass = options.toned ? tone(value) : ''
  return el('span', { class: `num${toneClass ? ` tone-${toneClass}` : ''}`, text: money(value, currency, options) })
}

export function pct(value: number | null | undefined, options: { toned?: boolean, signed?: boolean } = {}): HTMLElement {
  const toneClass = options.toned ? tone(value) : ''
  return el('span', { class: `num${toneClass ? ` tone-${toneClass}` : ''}`, text: percent(value, { signed: options.signed }) })
}

let infoCount = 0

// A labelled figure with an optional line under it. The info text opens
// under the figure from a small "i" beside the label: a tap, not a hover, so
// it works on a phone.
export function statTile(label: string, value: HTMLElement, sub: HTMLElement | string | null, info: string): HTMLElement {
  const id = `stat-info-${++infoCount}`
  const note = el('span', { class: 'stat-info', id, hidden: true, text: info })
  const button = el('button', { type: 'button', class: 'stat-info-button', 'aria-label': `About ${label}`, 'aria-expanded': 'false', 'aria-controls': id, text: 'i' })
  button.addEventListener('click', (event) => {
    event.stopPropagation()
    const open = note.hidden
    note.hidden = !open
    button.setAttribute('aria-expanded', String(open))
  })
  return el('div', { class: 'stat-tile' },
    el('span', { class: 'stat-head' }, el('span', { class: 'stat-label', text: label }), button),
    el('strong', { class: 'stat-value' }, value),
    sub ? el('span', { class: 'stat-sub' }, sub) : null,
    note)
}

// "No price for X" lines from the portfolio, shown once above the figures.
export function warningsNote(warnings: string[]): HTMLElement | null {
  if (!warnings.length) return null
  return el('div', { class: 'message message--warning wealth-warnings', role: 'note' },
    el('strong', { text: 'Some figures are incomplete.' }),
    el('span', { text: ` ${warnings.join('. ')}. Refresh prices in Settings, or add a manual price on the asset.` }))
}
