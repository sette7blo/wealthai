// Sheets on the asset page: edit its details, set a price by hand.
import { COIN_CURRENCIES, currencyOptions } from '../shared/currency-select.js'
import { el } from '../shared/dom.js'
import { ApiError } from '../shared/http.js'
import { openSheet } from '../shared/sheet.js'
import { ASSET_KINDS, setPrice, updateAsset, type Asset } from '../shared/wealth-api.js'

export function field(label: string, control: HTMLElement, hint?: string, wide = false): HTMLElement {
  return el('label', { class: `field${wide ? ' field--wide' : ''}` }, el('span', { class: 'field-label', text: label }), control, hint ? el('span', { class: 'field-hint', text: hint }) : null)
}

export function select(options: Array<[string, string]>, value: string): HTMLSelectElement {
  const element = el('select', { class: 'select' }, ...options.map(([key, label]) => el('option', { value: key, text: label })))
  element.value = value
  return element
}

// The 11 GICS sectors, as the server stores them (src/server/shared/sectors.js).
export const SECTORS = [
  'Communication Services', 'Consumer Discretionary', 'Consumer Staples', 'Energy', 'Financials',
  'Health Care', 'Industrials', 'Information Technology', 'Materials', 'Real Estate', 'Utilities'
]

export function errorText(error: unknown): string {
  return error instanceof ApiError ? error.message : 'Something went wrong.'
}

// A coin's price currency can change while no transaction was valued in it.
export function openEditAsset(asset: Asset, onSaved: (asset: Asset) => void, options: { hasTransactions?: boolean } = {}): void {
  const coin = asset.provider === 'coingecko'
  const pricedIn = select(currencyOptions(COIN_CURRENCIES, asset.currency), asset.currency)
  pricedIn.disabled = Boolean(options.hasTransactions)
  const pricedHint = options.hasTransactions
    ? 'Fixed: this coin\'s transactions were valued in it.'
    : `Changing it fetches its prices again in the new currency${asset.valueEstimate ? ' and clears your value per share' : ''}.`
  const name = el('input', { class: 'input', value: asset.name, maxlength: 120, required: true })
  const kind = select(ASSET_KINDS, asset.kind)
  const isin = el('input', { class: 'input', value: asset.isin ?? '', maxlength: 12, placeholder: 'IE00BK5BQT80' })
  const country = el('input', { class: 'input', value: asset.country ?? '', maxlength: 60, placeholder: 'United States' })
  const sectorNames = asset.sector && !SECTORS.includes(asset.sector) ? [...SECTORS, asset.sector] : SECTORS
  const sector = select([['', 'Not set'], ...sectorNames.map((name): [string, string] => [name, name])], asset.sector ?? '')
  const website = el('input', { class: 'input', value: asset.website ?? '', maxlength: 120, placeholder: 'amazon.com', inputmode: 'url', autocapitalize: 'off', spellcheck: 'false' })
  const message = el('p', { class: 'field-error', role: 'alert' })
  const save = el('button', { type: 'submit', class: 'button button--accent', text: 'Save' })
  const form = el('form', { class: 'form-grid' },
    field('Name', name, undefined, true),
    coin ? field('Priced in', pricedIn, pricedHint, true) : null,
    field('Class', kind), field('ISIN', isin),
    field('Country', country, 'For the allocation by country. A world ETF can say "Global".'), field('Sector', sector),
    field('Website', website, 'The logo is this site\'s icon. Change it to fetch another.', true),
    el('div', { class: 'field--wide' }, message))
  const dialog = openSheet({ title: `Edit ${asset.symbol}`, content: form, footer: [save] })
  save.setAttribute('form', 'edit-asset')
  form.id = 'edit-asset'
  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    save.disabled = true
    try {
      const saved = await updateAsset(asset.id, { name: name.value, kind: kind.value as Asset['kind'], isin: isin.value || null, country: country.value || null, sector: sector.value || null, website: website.value || null, ...(coin && !pricedIn.disabled ? { currency: pricedIn.value } : {}) })
      dialog.close()
      onSaved(saved)
    } catch (error) {
      message.textContent = errorText(error)
      save.disabled = false
    }
  })
}

export function openSetPrice(asset: Asset, onSaved: () => void): void {
  const today = new Date().toISOString().slice(0, 10)
  const date = el('input', { class: 'input', type: 'date', value: today, max: today, required: true })
  const close = el('input', { class: 'input', type: 'number', step: 'any', min: 0, required: true, inputmode: 'decimal' })
  const message = el('p', { class: 'field-error', role: 'alert' })
  const save = el('button', { type: 'submit', class: 'button button--accent', text: 'Save price', form: 'set-price' })
  const form = el('form', { class: 'form-grid', id: 'set-price' },
    field('Date', date), field(`Price in ${asset.currency}`, close),
    el('p', { class: 'field-hint field--wide', text: asset.provider === 'manual'
      ? 'This asset has no price source; the latest price you set is what it is worth.'
      : 'A price you set wins over the fetched one for that day.' }),
    el('div', { class: 'field--wide' }, message))
  const dialog = openSheet({ title: `Price of ${asset.symbol}`, content: form, footer: [save] })
  close.focus()
  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    save.disabled = true
    try {
      await setPrice(asset.id, { date: date.value, close: Number(close.value) })
      dialog.close()
      onSaved()
    } catch (error) {
      message.textContent = errorText(error)
      save.disabled = false
    }
  })
}

// A fund's MER, from its fact sheet; empty clears it.
export function openSetMer(asset: Asset, onSaved: () => void): void {
  const mer = el('input', { class: 'input', type: 'number', step: 'any', min: 0, max: 10, inputmode: 'decimal', value: asset.mer ?? '', placeholder: '0.20' })
  const message = el('p', { class: 'field-error', role: 'alert' })
  const save = el('button', { type: 'submit', class: 'button button--accent', text: 'Save', form: 'set-mer' })
  const form = el('form', { class: 'form-grid', id: 'set-mer' },
    field('MER, percent a year', mer, 'The management expense ratio on the fund\'s fact sheet or its issuer\'s page. Leave it empty to clear it.', true),
    el('div', { class: 'field--wide' }, message))
  const dialog = openSheet({ title: `${asset.symbol}'s fee`, content: form, footer: [save] })
  mer.focus()
  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    save.disabled = true
    try {
      await updateAsset(asset.id, { mer: mer.value === '' ? null : Number(mer.value) })
      dialog.close()
      onSaved()
    } catch (error) {
      message.textContent = errorText(error)
      save.disabled = false
    }
  })
}
