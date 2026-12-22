// Income: suggested dividends, yield and the calendar. instruction.md 9.8.
import { request } from './http.js'
import type { FundCheck } from './owner-api.js'
import { query } from './wealth-api.js'

export interface DividendSuggestion {
  accountId: number
  accountName: string
  assetId: number
  symbol: string | null
  assetName: string | null
  exDate: string
  payDate: string | null
  date: string
  units: number
  perUnit: number
  currency: string
  amount: number
  withheld: number
  estimated: boolean
}

export interface IncomeHolding {
  assetId: number
  symbol: string
  name: string
  currency: string
  // An ETF or fund, and whether its price held up while it paid.
  fund: boolean
  payout: FundCheck['payout'] | null
  perYear: number | null
  trailingPerUnit: number
  yield: number | null
  yieldOnCost: number | null
  forward: number
  forwardBase: number | null
  next: { exDate: string, payDate: string | null, perUnit: number, amount: number, estimated: boolean } | null
}

export interface IncomePart { forwardBase: number | null, receivedBase: number | null }

export interface IncomeSummary {
  currency: string
  asOf: string
  holdings: IncomeHolding[]
  forwardBase: number | null
  receivedBase: number | null
  companies: IncomePart
  funds: IncomePart
  yield: number | null
}

export type CalendarType = 'ex' | 'pay' | 'earnings' | 'received'

export interface CalendarEntry {
  type: CalendarType
  date: string
  assetId: number
  symbol: string | null
  name: string | null
  exDate?: string
  perUnit?: number
  currency?: string
  units?: number
  amount?: number | null
  amountBase?: number | null
  estimated?: boolean
  // A watched asset not held: its dates, without amounts.
  watched?: boolean
}

export interface IncomeCalendar {
  currency: string
  baseCurrency: string
  from: string
  to: string
  entries: CalendarEntry[]
}

export const getDividendSuggestions = async (account?: number | null): Promise<DividendSuggestion[]> => (await request<{ suggestions: DividendSuggestion[] }>(`/api/income/suggestions${query({ account })}`)).suggestions
export const dismissDividend = (input: { accountId: number, assetId: number, exDate: string }): Promise<void> => request('/api/income/suggestions/dismiss', { method: 'POST', body: input })
// A held or watched stock's next results, estimated when Nasdaq's data vendor
// guesses it; or none yet, and why: not announced, or no source covers it
// (over the counter, or listed outside the US and Canada).
export interface ResultDate { assetId: number, symbol: string, name: string, held: boolean, date: string, estimated: boolean }
export interface UndatedResult { assetId: number, symbol: string, name: string, held: boolean, reason: 'notAnnounced' | 'noSource' }
export interface IncomeResults { rows: ResultDate[], undated: UndatedResult[] }

export const getIncomeResults = (account?: number | null): Promise<IncomeResults> => request(`/api/income/results${query({ account })}`)
export const getIncomeSummary = (account?: number | null): Promise<IncomeSummary> => request(`/api/income/summary${query({ account })}`)
export const getIncomeCalendar = (filter: { from?: string | null, to?: string | null, account?: number | null } = {}): Promise<IncomeCalendar> =>
  request(`/api/income/calendar${query({ from: filter.from, to: filter.to, account: filter.account })}`)

export interface OwedDividend {
  accountId: number
  assetId: number
  exDate: string
  payDate: string | null
  date: string
  units: number
  perUnit: number
  currency: string
  amount: number
  withheld: number
}

export interface DividendRecord {
  assetId: number
  symbol: string
  currency: string | null
  perYear: number | null
  years: Array<{ year: number, perUnit: number, payments: number, partial: boolean }>
  past: Array<{ exDate: string, payDate: string | null, perUnit: number, currency: string, units: number, status: 'recorded' | 'owed' | 'dismissed' | 'not-held' | 'coming', owed: OwedDividend[] }>
  coming: Array<{ exDate: string, payDate: string | null, perUnit: number, currency: string, estimated: boolean }>
  earnings: string[]
  // The first of earnings is estimated by Nasdaq's data vendor, not set by the company.
  nextEarningsEstimated?: boolean
}

export const getDividendRecord = (assetId: number): Promise<DividendRecord> => request(`/api/income/assets/${assetId}`)
