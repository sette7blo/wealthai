// Your limits on an asset: a price below or above, a share of the portfolio.
// Crossing one is told once on the Overview. instruction.md 9.21.
import { el } from '../shared/dom.js'
import { getLimits, limitsText, saveLimits, type AssetLimits } from '../shared/moments-api.js'
import { openSheet } from '../shared/sheet.js'
import type { Asset } from '../shared/wealth-api.js'
import { errorText, field } from './asset-sheets.js'

function openLimits(asset: Asset, limits: AssetLimits, onSaved: (limits: AssetLimits) => void): void {
  const input = (value: number | null, max?: number): HTMLInputElement => el('input', { class: 'input', type: 'number', step: 'any', min: 0, ...(max ? { max } : {}), inputmode: 'decimal', value: value ?? '' })
  const below = input(limits.priceBelow)
  const above = input(limits.priceAbove)
  const share = input(limits.shareAbove === null ? null : Math.round(limits.shareAbove * 1000) / 10, 99)
  const message = el('p', { class: 'field-error', role: 'alert' })
  const save = el('button', { type: 'submit', class: 'button button--accent', text: 'Save', form: 'set-limits' })
  const form = el('form', { class: 'form-grid', id: 'set-limits' },
    field(`Price falls below, ${asset.currency}`, below),
    field(`Price rises above, ${asset.currency}`, above),
    field('Share of the portfolio above, %', share, 'For this one only. Settings, Your profile, has one for every holding that is not a fund.', true),
    el('p', { class: 'field-hint field--wide', text: 'You are told once each time one is crossed, on the Overview. Leave a box empty for none.' }),
    el('div', { class: 'field--wide' }, message))
  const dialog = openSheet({ title: `When to tell you about ${asset.symbol}`, content: form, footer: [save] })
  below.focus()
  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    save.disabled = true
    const number = (from: HTMLInputElement): number | null => (from.value === '' ? null : Number(from.value))
    const percent = number(share)
    try {
      const lower = number(below)
      const upper = number(above)
      if ([lower, upper, percent].some((value) => value !== null && value <= 0)) throw new Error('Enter numbers above 0, or leave a box empty.')
      if (lower !== null && upper !== null && lower >= upper) throw new Error('The lower price must be below the higher one.')
      const saved = await saveLimits(asset.id, { priceBelow: lower, priceAbove: upper, shareAbove: percent === null ? null : percent / 100 })
      dialog.close()
      onSaved(saved)
    } catch (error) {
      message.textContent = error instanceof Error && error.constructor === Error ? error.message : errorText(error)
      save.disabled = false
    }
  })
}

export function limitsLine(asset: Asset): HTMLElement {
  const line = el('p', { class: 'field-hint asset-limits' })
  const draw = (limits: AssetLimits): void => {
    const text = limitsText(limits, asset.currency)
    const change = el('button', { type: 'button', class: 'link-button', text: text ? 'Change' : 'Tell me at a price or share' })
    change.addEventListener('click', () => openLimits(asset, limits, draw))
    line.replaceChildren(text, change)
  }
  getLimits(asset.id).then(draw, () => {})
  return line
}
