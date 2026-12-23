// Companies side by side (instruction.md 9.22).
import { request } from './http.js'
import type { Checklist, ValueReview } from './owner-api.js'

// Over the shared years that have the figure.
export interface Spread { average: number, lowest: number, years: number }

export interface ComparedCompany {
  assetId: number
  symbol: string
  name: string
  sector: string | null
  country: string | null
  currency: string
  hasFigures: boolean
  // A bank or insurer: debt, invested capital, margins and revenue
  // growth are left out.
  financial: boolean
  periodEnds: string[]
  returnOnEquity: Spread | null
  returnOnCapital: Spread | null
  grossMargin: Spread | null
  netMargin: Spread | null
  revenueGrowth: number | null
  earningsGrowth: number | null
  retainedEarnings: number | null
  debtToEquity: number | null
  interestCover: number | null
  price: number | null
  priceEarnings: number | null
  earningsYield: number | null
  ownerEarningsYield: number | null
  valueEstimate: number | null
  marginOfSafety: number | null
  valueReview: ValueReview | null
  checklist: Checklist | null
}

export interface Comparison { years: number[], companies: ComparedCompany[] }

export const COMPARE_MAX = 4
export const getComparison = (assetIds: number[]): Promise<Comparison> => request(`/api/portfolio/compare?assets=${assetIds.join(',')}`)

// The companies in the address: "?assets=3,8", at most four, each once.
export function chosenAssets(value: string | null): number[] {
  const ids = (value ?? '').split(',').map(Number).filter((id) => Number.isInteger(id) && id > 0)
  return [...new Set(ids)].slice(0, COMPARE_MAX)
}

// Which columns hold the best figure of a row, to print bold: none unless
// two companies or more have it and they differ.
export function bestOf(values: Array<number | null>, better: 'high' | 'low'): boolean[] {
  const known = values.filter((value): value is number => value !== null && Number.isFinite(value))
  if (known.length < 2 || new Set(known).size < 2) return values.map(() => false)
  const best = better === 'high' ? Math.max(...known) : Math.min(...known)
  return values.map((value) => value === best)
}

export function yearsText(years: number[]): string {
  if (!years.length) return 'They have no fiscal year in common, so only today\'s figures are compared.'
  if (years.length === 1) return `Over fiscal ${years[0]}, the only year all of them have.`
  return `Over fiscal ${years[0]} to ${years.at(-1)}, the years all of them have.`
}
