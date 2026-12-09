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

// One floating bubble for every tile's "i": shown while the mouse rests on
// the "i", kept open by a click or tap, closed by a tap elsewhere, a scroll or
// Escape. Above the "i" when there is room, below it otherwise.
let bubble: HTMLElement | null = null
let owner: HTMLButtonElement | null = null
let pinned = false
let hoverTimer = 0

function closeTip(): void {
  window.clearTimeout(hoverTimer)
  if (!bubble || !owner) return
  bubble.hidden = true
  owner.setAttribute('aria-expanded', 'false')
  owner = null
  pinned = false
}

function tipElement(): HTMLElement {
  if (bubble) return bubble
  bubble = el('div', { class: 'info-tip', id: 'info-tip', role: 'tooltip', hidden: true }, el('span', { class: 'info-tip-text' }), el('span', { class: 'info-tip-arrow', 'aria-hidden': 'true' }))
  document.body.append(bubble)
  document.addEventListener('pointerdown', (event) => {
    const target = event.target as Node
    if (owner && !owner.contains(target) && !bubble!.contains(target)) closeTip()
  })
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape') closeTip() })
  window.addEventListener('scroll', closeTip, { capture: true, passive: true })
  window.addEventListener('resize', closeTip)
  return bubble
}

function openTip(button: HTMLButtonElement, text: string): void {
  const tip = tipElement()
  if (owner && owner !== button) owner.setAttribute('aria-expanded', 'false')
  owner = button
  tip.querySelector('.info-tip-text')!.textContent = text
  tip.hidden = false
  button.setAttribute('aria-expanded', 'true')
  const gap = 8
  const edge = 10
  const anchor = button.getBoundingClientRect()
  const width = tip.offsetWidth
  const height = tip.offsetHeight
  const centre = anchor.left + anchor.width / 2
  const left = Math.min(Math.max(centre - width / 2, edge), window.innerWidth - width - edge)
  const above = anchor.top - height - gap >= edge
  tip.dataset.side = above ? 'above' : 'below'
  tip.style.left = `${left}px`
  tip.style.top = `${above ? anchor.top - height - gap : anchor.bottom + gap}px`
  tip.style.setProperty('--arrow-x', `${centre - left}px`)
}

export function infoButton(label: string, text: string): HTMLButtonElement {
  const button = el('button', { type: 'button', class: 'stat-info-button', 'aria-label': `About ${label}`, 'aria-describedby': 'info-tip', 'aria-expanded': 'false', text: 'i' }) as HTMLButtonElement
  button.addEventListener('click', (event) => {
    event.stopPropagation()
    if (owner === button && pinned) return closeTip()
    openTip(button, text)
    pinned = true
  })
  // Hover only for a mouse; a touch opens it with the click above.
  button.addEventListener('pointerenter', (event) => {
    if (event.pointerType !== 'mouse') return
    window.clearTimeout(hoverTimer)
    hoverTimer = window.setTimeout(() => { if (!pinned || owner !== button) { pinned = false; openTip(button, text) } }, 120)
  })
  button.addEventListener('pointerleave', (event) => {
    window.clearTimeout(hoverTimer)
    if (event.pointerType === 'mouse' && owner === button && !pinned) closeTip()
  })
  button.addEventListener('focus', () => { if (button.matches(':focus-visible')) openTip(button, text) })
  button.addEventListener('blur', () => { if (owner === button) closeTip() })
  return button
}

// A labelled figure with an optional line under it, and an "i" that explains it.
export function statTile(label: string, value: HTMLElement, sub: HTMLElement | string | null, info: string): HTMLElement {
  return el('div', { class: 'stat-tile' },
    el('span', { class: 'stat-head' }, el('span', { class: 'stat-label', text: label }), infoButton(label, info)),
    el('strong', { class: 'stat-value' }, value),
    sub ? el('span', { class: 'stat-sub' }, sub) : null)
}

// "No price for X" lines from the portfolio, shown once above the figures.
export function warningsNote(warnings: string[]): HTMLElement | null {
  if (!warnings.length) return null
  return el('div', { class: 'message message--warning wealth-warnings', role: 'note' },
    el('strong', { text: 'Some figures are incomplete.' }),
    el('span', { text: ` ${warnings.join('. ')}. Refresh prices in Settings, or add a manual price on the asset.` }))
}
