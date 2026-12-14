// The owner's view of a company and the earnings owned. instruction.md 9.10.
import { request } from './http.js'
import { query, type Asset } from './wealth-api.js'

export interface BusinessYear {
  periodEnd: string
  revenue: number | null
  netIncome: number | null
  // Net income without one-time items; Yahoo figures only.
  normalizedIncome: number | null
  equity: number | null
  debt: number | null
  operatingCashFlow: number | null
  capitalExpenditures: number | null
  ownerEarnings: number | null
  boughtBack: number | null
  returnOnEquity: number | null
  netMargin: number | null
  debtToEquity: number | null
}

export type FigureSource = 'nasdaq' | 'tmx' | 'yahoo'

export const FIGURE_SOURCES: Record<FigureSource, string> = { nasdaq: 'Nasdaq', tmx: 'TMX Money', yahoo: 'Yahoo Finance' }

export interface CurrentFigures {
  source: FigureSource
  shares: number | null
  sharesPerReceipt: number | null
  eps: number | null
  epsWithoutOneTimeItems: boolean
  ownerEarningsPerShare: number | null
  priceEarnings: number | null
  earningsYield: number | null
  ownerEarningsYield: number | null
  returnOnEquity: number | null
  debtToEquity: number | null
  priceToBook: number | null
  marketValue: number | null
}

export interface OwnerView {
  currency: string
  asset: Asset
  price: number | null
  // currentSource: where the share count and current figures come from.
  figures: { source: FigureSource, currentSource: FigureSource, currency: string, price: number | null, years: BusinessYear[], current: CurrentFigures } | null
  valueEstimate: number | null
  valueEstimateDate: string | null
  marginOfSafety: number | null
  thesis: string | null
  lookThrough: { units: number, earnings: number | null, earningsBase: number | null } | null
}

export interface LookThrough {
  currency: string
  earningsBase: number
  // The value of the stocks with known earnings, what they earn on it, their
  // last 12 months of dividends and the part of the earnings kept.
  valueBase: number
  earningsYield: number | null
  dividendsBase: number | null
  kept: number | null
  // Weighted by value.
  returnOnEquity: number | null
  debtToEquity: number | null
  covered: number | null
  holdings: Array<{ assetId: number, symbol: string, eps: number, currency: string, earnings: number, earningsBase: number, valueBase: number, earningsYield: number | null, dividendsBase: number | null }>
  // Held but not counted: funds, and stocks without figures; largest first.
  uncounted: Array<{ assetId: number, symbol: string, valueBase: number, reason: 'fund' | 'noFigures' }>
}

export const getOwnerView = (assetId: number): Promise<OwnerView> => request(`/api/portfolio/assets/${assetId}/owner`)
export const getLookThrough = (account?: number | null): Promise<LookThrough> => request(`/api/portfolio/look-through${query({ account })}`)

export interface WatchRow {
  asset: Asset
  held: boolean
  price: number | null
  date: string | null
  dayChange: number | null
  valueEstimate: number | null
  marginOfSafety: number | null
  earningsYield: number | null
  returnOnEquity: number | null
  priceEarnings: number | null
  dividendYield: number | null
  nextEarnings: string | null
}

export const getWatchlist = async (): Promise<WatchRow[]> => (await request<{ rows: WatchRow[] }>('/api/portfolio/watchlist')).rows
