import type { PageRoute } from '../app/pages.js'
import { renderCompare } from './compare.js'
import { renderHoldings } from './page.js'
import { renderWatchlist } from './watchlist.js'

export const pages: PageRoute[] = [
  { pattern: '/compare', render: renderCompare },
  { pattern: '/holdings', render: renderHoldings },
  { pattern: '/watchlist', render: renderWatchlist }
]
