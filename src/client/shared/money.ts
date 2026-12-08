// Number formatting for every page, and privacy mode: per device, it hides
// amounts and quantities (not prices or percentages) so the screen can be
// shown to someone else.

const KEY = 'wealthai.privacy'
export const MASK = '•••••'

const listeners = new Set<() => void>()

function storedPrivacy(): boolean {
  try {
    return globalThis.localStorage?.getItem(KEY) === 'on'
  } catch {
    return false
  }
}

let hidden = storedPrivacy()

export function privacyOn(): boolean {
  return hidden
}

export function setPrivacy(on: boolean): void {
  hidden = on
  try {
    if (on) globalThis.localStorage?.setItem(KEY, 'on')
    else globalThis.localStorage?.removeItem(KEY)
  } catch {
    // Storage blocked: the choice lasts until the page reloads.
  }
  for (const listener of listeners) listener()
}

export function onPrivacyChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const formats = new Map<string, Intl.NumberFormat>()

function format(key: string, options: Intl.NumberFormatOptions): Intl.NumberFormat {
  let formatter = formats.get(key)
  if (!formatter) {
    formatter = new Intl.NumberFormat(undefined, options)
    formats.set(key, formatter)
  }
  return formatter
}

function currencyFormat(currency: string, digits: number, compact: boolean): Intl.NumberFormat {
  const key = `${currency}|${digits}|${compact}`
  try {
    return format(key, compact
      ? { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 1 }
      : { style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits })
  } catch {
    return format(`${key}|plain`, { minimumFractionDigits: digits, maximumFractionDigits: digits })
  }
}

export interface MoneyOptions {
  // "+" in front of gains, for changes and results.
  signed?: boolean
  compact?: boolean
  // Unit prices are public market data and stay visible in privacy mode.
  isPrice?: boolean
}

// Small unit prices (a coin at 0.0004) keep their significant digits.
function priceDigits(value: number): number {
  const size = Math.abs(value)
  if (size === 0 || size >= 1) return 2
  return Math.min(8, Math.max(2, 1 - Math.floor(Math.log10(size)) + 2))
}

export function money(value: number | null | undefined, currency: string, options: MoneyOptions = {}): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  if (hidden && !options.isPrice) return MASK
  const digits = options.isPrice ? priceDigits(value) : 2
  const text = currencyFormat(currency, digits, Boolean(options.compact)).format(value)
  return options.signed && value > 0 ? `+${text}` : text
}

export function percent(value: number | null | undefined, options: { signed?: boolean } = {}): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  const text = format('pct', { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value)
  return options.signed && value > 0 ? `+${text}` : text
}

export function quantity(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  if (hidden) return MASK
  return format('qty', { maximumFractionDigits: 8 }).format(value)
}

// "gain", "loss" or "" for a signed result; tiny rounding noise is neutral.
export function tone(value: number | null | undefined): 'gain' | 'loss' | '' {
  if (value === null || value === undefined || !Number.isFinite(value) || Math.abs(value) < 0.005) return ''
  return value > 0 ? 'gain' : 'loss'
}

export function shortDate(value: string | null | undefined): string {
  if (!value) return '—'
  const date = new Date(`${value.slice(0, 10)}T12:00:00Z`)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
}
