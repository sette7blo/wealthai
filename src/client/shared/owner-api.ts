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
  // Paid to shareholders, and common shares at the year's end.
  dividendsPaid: number | null
  sharesOutstanding: number | null
  returnOnEquity: number | null
  // Operating earnings less tax, over debt plus equity.
  returnOnCapital: number | null
  // Operating earnings over interest.
  interestCover: number | null
  grossMargin: number | null
  netMargin: number | null
  debtToEquity: number | null
}

export type FigureSource = 'nasdaq' | 'tmx' | 'yahoo' | 'report'

export const FIGURE_SOURCES: Record<FigureSource, string> = { nasdaq: 'Nasdaq', tmx: 'TMX Money', yahoo: 'Yahoo Finance', report: 'the company\'s report' }

// Return on retained earnings over the years shown: growth in earnings per
// share over the earnings per share kept; unknown with a reason.
export interface RetainedEarnings {
  value: number | null
  growth?: number
  kept?: number
  from?: string
  to?: string
  years: number
  noDividends: boolean
  reason?: 'years' | 'loss' | 'kept'
}
export interface MarginRange { high: number, low: number, years: number }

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

// Why your value needs checking: results on that date, or a fiscal year that
// ended then, after the day it was set or confirmed; or more than a year old.
export interface ValueReview { reason: 'results' | 'year' | 'age', date: string | null, valuedOn: string }
export interface ValueEntry { date: string, action: 'set' | 'confirmed' | 'removed', value: number | null, price: number | null, currency: string }

// A fund's check. paid: of its first price; undone: the part of what it paid
// that the fall in its price took back. instruction.md 9.17.
export interface FundCheck {
  from: string | null
  to: string | null
  mer: number | null
  payoutRate: number | null
  payout: { passed: boolean | null, reason?: 'short' | 'none', paid?: number, priceChange?: number, undone?: number }
  against: { passed: boolean | null, reason?: 'short' | 'none' | 'self' | 'start', value?: number | null, benchmark?: number }
  benchmark: { symbol: string, name: string } | null
}

export const confirmValue = (assetId: number): Promise<Asset> => request<{ asset: Asset }>(`/api/assets/${assetId}/confirm-value`, { method: 'POST' }).then((data) => data.asset)

export interface OwnerView {
  currency: string
  asset: Asset
  price: number | null
  // currentSource: where the share count and current figures come from.
  // reportYears: fiscal years the owner read from the company's report.
  figures: { source: FigureSource, currentSource: FigureSource, currency: string, reportYears: string[], price: number | null, years: BusinessYear[], current: CurrentFigures, retainedEarnings: RetainedEarnings, margins: { gross: MarginRange | null, net: MarginRange | null } } | null
  valueEstimate: number | null
  valueEstimateDate: string | null
  marginOfSafety: number | null
  fundCheck: FundCheck | null
  valueReview: ValueReview | null
  valueHistory: ValueEntry[]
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
  valueReview: ValueReview | null
  earningsYield: number | null
  returnOnEquity: number | null
  priceEarnings: number | null
  dividendYield: number | null
  nextEarnings: string | null
  // Estimated by Nasdaq's data vendor from past dates, not set by the company.
  nextEarningsEstimated?: boolean
  checklist: Checklist | null
}

export const getWatchlist = async (): Promise<WatchRow[]> => (await request<{ rows: WatchRow[] }>('/api/portfolio/watchlist')).rows

// Tests of a business and its price; passed is null when unknown.
export type CheckKey = 'earningsYield' | 'ownerEarningsYield' | 'belowValue' | 'debt' | 'returnOnEquity' | 'returnOnCapital' | 'profitable'
// What a test measured: the yield, margin of safety, debt to equity, lowest
// yearly return or years profitable; against: the bond yield; average: the yearly returns';
// cover: interest cover; years: how many it used; owing: equity below zero;
// unreported: no debt figure in the latest year; wanted: the margin of
// safety the owner wants; reason: why it is unknown.
export interface CheckTest {
  key: CheckKey
  passed: boolean | null
  value?: number | null
  against?: number | null
  years?: number | null
  average?: number | null
  cover?: number | null
  owing?: boolean
  unreported?: boolean
  wanted?: number
  // The owner's value needs checking.
  review?: boolean
  reason?: 'bond' | 'equity' | 'financial' | 'figures' | 'value'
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

// A fiscal year read from the company's annual report: full units, in its
// currency, signed as the market data's are. instruction.md 9.10.
export type ReportField = 'revenue' | 'grossProfit' | 'operatingEarnings' | 'interestExpense' | 'pretaxIncome' | 'incomeTax' |
  'netIncome' | 'normalizedIncome' | 'totalAssets' | 'plantAndEquipment' | 'equity' | 'longTermDebt' | 'shortTermDebt' | 'leasesDue' |
  'operatingCashFlow' | 'capitalExpenditures' | 'depreciation' | 'workingCapitalChange' | 'stockIssuedOrBought' |
  'dividendsPaid' | 'sharesOutstanding'

export type ReportFigures = Partial<Record<ReportField, number>>

export interface ReportYear { periodEnd: string, currency: string, figures: ReportFigures }

// problem: why the year cannot be saved (the market data has it, or another
// currency); derived: figures worked out rather than printed.
export interface ReportProposal extends ReportYear { derived: ReportField[], note: string, problem: string | null, characters: number }

export const MAX_REPORT_BYTES = 25 * 1024 * 1024

export const readAnnualReport = (assetId: number, file: File): Promise<ReportProposal> =>
  request<{ proposal: ReportProposal }>(`/api/assets/${assetId}/annual-report`, { method: 'POST', raw: file, headers: { 'Content-Type': 'application/pdf' } }).then((data) => data.proposal)

export const saveReportYear = (assetId: number, year: ReportYear): Promise<ReportYear> =>
  request<{ year: ReportYear }>(`/api/assets/${assetId}/report-years`, { method: 'POST', body: year }).then((data) => data.year)

export const removeReportYear = (assetId: number, periodEnd: string): Promise<void> =>
  request<void>(`/api/assets/${assetId}/report-years/${periodEnd}`, { method: 'DELETE' })
