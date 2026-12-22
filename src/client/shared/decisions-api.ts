// Reviewing a purchase and the decisions kept. instruction.md 9.16.
import { request } from './http.js'
import type { Checklist, FundCheck, ValueReview } from './owner-api.js'

export interface PurchaseReview {
  assetId: number
  price: number | null
  priceDate: string | null
  currency: string
  baseCurrency: string
  valueEstimate: number | null
  marginOfSafety: number | null
  valueReview: ValueReview | null
  marginWanted: number
  checklist: Checklist | null
  fundCheck: FundCheck | null
  quantity: number | null
  // Of everything counted in the totals, cash included.
  weight: number | null
  weightAfter: number | null
  costBase: number | null
  // The part tracked cash does not cover.
  newMoneyBase: number | null
}

export interface Decision {
  id: number
  assetId: number
  date: string
  choice: 'buy' | 'pass'
  reason: string
  quantity: number | null
  price: number | null
  priceDate: string | null
  currency: string
  valueEstimate: number | null
  marginWanted: number | null
  checklist: Checklist | null
  weight: number | null
  weightAfter: number | null
  buys: Array<{ id: number, date: string, quantity: number, price: number, currency: string }>
}

export const getPurchaseReview = (assetId: number, quantity: number | null): Promise<PurchaseReview> =>
  request(`/api/portfolio/assets/${assetId}/purchase${quantity ? `?quantity=${quantity}` : ''}`)
export const listDecisions = async (assetId: number): Promise<Decision[]> => (await request<{ decisions: Decision[] }>(`/api/decisions?asset=${assetId}`)).decisions
export const keepDecision = async (body: { assetId: number, choice: Decision['choice'], reason: string, quantity: number | null }): Promise<Decision> =>
  (await request<{ decision: Decision }>('/api/decisions', { method: 'POST', body })).decision
export const deleteDecision = (id: number): Promise<void> => request(`/api/decisions/${id}`, { method: 'DELETE' })

// The decisions a buy of that day can have come from: to buy, made by then
// (a day of slack, as days are counted in UTC) and at most half a year before.
export function decisionsFor(decisions: Decision[], date: string): Decision[] {
  const day = Date.parse(date)
  return decisions.filter((decision) => {
    const before = (day - Date.parse(decision.date)) / 86_400_000
    return decision.choice === 'buy' && before >= -1 && before <= 183
  })
}
