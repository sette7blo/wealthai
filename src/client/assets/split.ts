// Pure rules for a fund's split as the owner edits it. Mirrors the server's
// checks in src/server/assets/breakdowns.js.
import type { Weight } from '../shared/breakdown-api.js'

export const SECTOR_NAMES = [
  'Communication Services', 'Consumer Discretionary', 'Consumer Staples', 'Energy', 'Financials',
  'Health Care', 'Industrials', 'Information Technology', 'Materials', 'Real Estate', 'Utilities', 'Other'
]

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024

export const total = (rows: Weight[]): number => Math.round(rows.reduce((sum, row) => sum + (Number.isFinite(row.weight) ? row.weight : 0), 0) * 100) / 100

// A list that does not add up to 100% within 1 point is worth a second look:
// a missed row, or a weight read from the benchmark's column.
export function totalWarning(rows: Weight[]): string | null {
  const used = rows.filter((row) => row.name.trim() && row.weight > 0)
  if (!used.length) return null
  const sum = total(used)
  if (sum > 101) return `Adds up to ${sum}%, more than 100%: it cannot be saved like this.`
  if (sum < 99) return `Adds up to ${sum}%. The other ${Math.round((100 - sum) * 100) / 100}% will show as Not set.`
  return null
}

// A fact sheet older than a year no longer describes the fund well.
export function isStale(asOf: string | null, today: string): boolean {
  if (!asOf) return false
  const limit = new Date(`${today}T00:00:00Z`)
  limit.setUTCFullYear(limit.getUTCFullYear() - 1)
  return asOf < limit.toISOString().slice(0, 10)
}

// The rows worth sending: named, with a weight above zero.
export const cleanRows = (rows: Weight[]): Weight[] => rows
  .map((row) => ({ name: row.name.trim(), weight: Number(row.weight) }))
  .filter((row) => row.name && Number.isFinite(row.weight) && row.weight > 0)

// "fund-docs.vanguard.com" for a link; uploads and hand entry as they are.
export function sourceLabel(source: string | null): string | null {
  if (!source) return null
  try {
    return new URL(source).hostname.replace(/^www\./, '')
  } catch {
    return source
  }
}
