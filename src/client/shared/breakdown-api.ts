// An ETF or fund's split by sector and country and its largest holdings, and
// reading them from a fact sheet. Server: src/server/assets/breakdowns.js, src/server/fact-sheets/.
import { request } from './http.js'

export interface Weight { name: string, weight: number }

// symbol: the ticker when the fact sheet gives one.
export interface FundHolding { name: string, symbol: string | null, weight: number }

export interface Breakdown {
  asOf: string | null
  source: string | null
  updatedAt: string
  sectors: Weight[]
  countries: Weight[]
  holdings: FundHolding[]
}

// A TSX ETF's split from TMX Money. reason: why it is not used (negative,
// other, total), null when it is. It has no as-of date.
export interface MarketSplit {
  source: string
  fetchedAt: string
  reason: string | null
  sectors: Weight[]
  countries: Weight[]
}

export interface BreakdownInput {
  asOf: string | null
  source: string | null
  sectors: Weight[]
  countries: Weight[]
  holdings: FundHolding[]
}

// What the Adviser read; nothing is saved until the owner saves it.
export interface Proposal extends BreakdownInput {
  // The MER the fact sheet prints, in percent; saved on the asset.
  mer: number | null
  note: string
  characters: number
}

export const getBreakdown = (assetId: number): Promise<{ breakdown: Breakdown | null, market: MarketSplit | null }> =>
  request(`/api/assets/${assetId}/breakdown`)

export const saveBreakdown = (assetId: number, input: BreakdownInput): Promise<Breakdown> =>
  request<{ breakdown: Breakdown }>(`/api/assets/${assetId}/breakdown`, { method: 'PUT', body: input }).then((data) => data.breakdown)

export const deleteBreakdown = (assetId: number): Promise<void> =>
  request<void>(`/api/assets/${assetId}/breakdown`, { method: 'DELETE' })

export const readFactSheetLink = (assetId: number, url: string): Promise<Proposal> =>
  request<{ proposal: Proposal }>(`/api/assets/${assetId}/fact-sheet`, { method: 'POST', body: { url } }).then((data) => data.proposal)

// A PDF, an .xlsx or a CSV; a browser that names no type sends it as bytes.
export function factSheetType(file: { name: string, type: string }): string {
  if (/\.pdf$/i.test(file.name)) return 'application/pdf'
  if (/\.xlsx$/i.test(file.name)) return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  if (/\.csv$/i.test(file.name)) return 'text/csv'
  return file.type || 'application/octet-stream'
}

export const readFactSheetFile = (assetId: number, file: File): Promise<Proposal> =>
  request<{ proposal: Proposal }>(`/api/assets/${assetId}/fact-sheet`, { method: 'POST', raw: file, headers: { 'Content-Type': factSheetType(file) } }).then((data) => data.proposal)
