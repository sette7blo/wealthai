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
  // Of capital spending, the part estimated to maintain the business.
  maintenanceSpending: number | null
  depreciation: number | null
  // Cash freed (above zero) or tied up (below zero) in working capital.
  workingCapitalChange: number | null
  // Lease principal paid, estimated; only for IFRS reporters.
  leasePayments: number | null
  ownerEarnings: number | null
  boughtBack: number | null
  returnOnEquity: number | null
  // Operating earnings less tax, over debt plus equity.
  returnOnCapital: number | null
  // Operating earnings over interest.
  interestCover: number | null
  grossMargin: number | null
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
  checklist: Checklist | null
  bondYield: { date: string, value: number } | null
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
  checklist: Checklist | null
}

export const getWatchlist = async (): Promise<WatchRow[]> => (await request<{ rows: WatchRow[] }>('/api/portfolio/watchlist')).rows

// Tests of a business and its price; passed is null when unknown.
export type CheckKey = 'earningsYield' | 'ownerEarningsYield' | 'belowValue' | 'debt' | 'returnOnEquity' | 'returnOnCapital' | 'profitable'
// What a test measured: the yield, margin of safety, debt to equity, lowest
// yearly return or years profitable; against: the bond yield; average: the yearly returns';
// cover: interest cover; years: how many it used; owing: equity below zero;
// reason: why it is unknown.
export interface CheckTest {
  key: CheckKey
  passed: boolean | null
  value?: number | null
  against?: number | null
  years?: number | null
  average?: number | null
  cover?: number | null
  owing?: boolean
  reason?: 'bond' | 'financial' | 'figures' | 'value'
}
// The guide's funnel: the business, then its price. A stage passes when
// every test passes, fails when any fails, and is unknown otherwise.
export interface CheckStage { key: 'business' | 'price', passed: boolean | null, tests: CheckTest[] }
export interface Checklist { stages: CheckStage[] }
export const STAGE_NAMES: Record<CheckStage['key'], string> = { business: 'Business', price: 'Price' }
export const CHECK_LABELS: Record<CheckKey, string> = {
  earningsYield: 'Earns more than a 10-year Treasury pays',
  ownerEarningsYield: 'Owner earnings beat a 10-year Treasury',
  debt: 'Debt it can carry',
  returnOnEquity: 'Return on equity 15%+ every year',
  returnOnCapital: 'Return on invested capital 15%+ every year',
  profitable: 'Profitable every year',
  belowValue: 'Price below your value'
}
// The same, as short as a card or a table cell needs them.
export const SHORT_CHECKS: Record<CheckKey, string> = {
  earningsYield: 'Earns more than bonds',
  ownerEarningsYield: 'Owner earnings beat bonds',
  belowValue: 'Below your value',
  debt: 'Debt it can carry',
  returnOnEquity: 'Return on equity 15%+',
  returnOnCapital: 'Return on capital 15%+',
  profitable: 'Profitable every year'
}

// How far through the funnel: "Business passes, price does not". The
// business failing or unknown ends it there.
export function funnelText(list: Checklist): string {
  const [business, price] = list.stages
  if (business.passed === false) return 'Business does not pass'
  if (business.passed === null) return 'Business unknown'
  return price.passed === true ? 'Business and price pass' : price.passed === false ? 'Business passes, price does not' : 'Business passes, price unknown'
}

// Where it stops: the first test failed in the first stage not passed, or
// how many are unknown there. Null when both pass.
export function funnelStop(list: Checklist): string | null {
  const stage = list.stages.find((entry) => entry.passed !== true)
  if (!stage) return null
  const failed = stage.tests.find((test) => test.passed === false)
  if (failed) return SHORT_CHECKS[failed.key]
  const unknown = stage.tests.filter((test) => test.passed === null && test.reason !== 'financial').length
  return `${unknown} unknown`
}
