// A currency menu: the ECB currencies, the ones Wealthai has exchange rates
// for, each with its name. A code already in use stays listed.
import { el } from './dom.js'

export const ECB_CURRENCIES = ['AUD', 'BRL', 'CAD', 'CHF', 'CNY', 'CZK', 'DKK', 'EUR', 'GBP', 'HKD', 'HUF', 'IDR', 'ILS', 'INR', 'ISK', 'JPY', 'KRW', 'MXN', 'MYR', 'NOK', 'NZD', 'PHP', 'PLN', 'RON', 'SEK', 'SGD', 'THB', 'TRY', 'USD', 'ZAR']
// CoinGecko prices coins in all of them but these.
export const COIN_CURRENCIES = ECB_CURRENCIES.filter((code) => code !== 'ISK' && code !== 'RON')

let names: Intl.DisplayNames | null = null
export function currencyName(code: string): string {
  try {
    names ??= new Intl.DisplayNames(undefined, { type: 'currency' })
    const name = names.of(code)
    return name && name !== code ? name : ''
  } catch {
    return ''
  }
}

export function currencyOptions(codes: string[], current = ''): Array<[string, string]> {
  return [...new Set([...codes, ...(current ? [current] : [])])].sort().map((code) => {
    const name = currencyName(code)
    return [code, name ? `${code} · ${name}` : code]
  })
}

// empty: a first choice with no code, labelled with this text.
export function currencySelect(current: string, options: { codes?: string[], empty?: string } = {}): HTMLSelectElement {
  const control = el('select', { class: 'select' },
    options.empty !== undefined ? el('option', { value: '', text: options.empty }) : null,
    ...currencyOptions(options.codes ?? ECB_CURRENCIES, current).map(([value, text]) => el('option', { value, text })))
  control.value = current
  return control
}
