import type { PageRoute } from '../app/pages.js'
import { renderHoldings } from './page.js'
import { renderWatchlist } from './watchlist.js'

export const pages: PageRoute[] = [
  { pattern: '/holdings', render: renderHoldings },
  { pattern: '/watchlist', render: renderWatchlist }
]
