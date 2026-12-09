// Where the dock was opened: the page decides the starter questions, the
// address decides the focus (an asset's page, or an account chosen in a
// page's filter). Pure, so it is tested without a page.
import type { AdviserFocus } from '../shared/adviser-api.js'

export type AdviserPage = 'overview' | 'asset' | 'income' | 'watchlist' | 'holdings' | 'results' | 'activity' | 'other'

export interface Place {
  page: AdviserPage
  focus: AdviserFocus
}

const PAGES: Record<string, AdviserPage> = {
  '/': 'overview',
  '/income': 'income',
  '/watchlist': 'watchlist',
  '/holdings': 'holdings',
  '/results': 'results',
  '/transactions': 'activity'
}

const positive = (value: string | null): number | null => {
  const id = Number(value)
  return Number.isInteger(id) && id > 0 ? id : null
}

export function placeFrom(path: string, search: string): Place {
  const clean = path.replace(/\/+$/, '') || '/'
  const asset = /^\/assets\/(\d+)$/.exec(clean)
  if (asset) return { page: 'asset', focus: { kind: 'asset', id: Number(asset[1]) } }
  const page = PAGES[clean] ?? 'other'
  const account = page === 'other' || page === 'watchlist' ? null : positive(new URLSearchParams(search).get('account'))
  return { page, focus: account ? { kind: 'account', id: account } : { kind: 'portfolio', id: null } }
}
