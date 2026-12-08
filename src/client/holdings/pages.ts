import type { PageRoute } from '../app/pages.js'
import { renderHoldings } from './page.js'

export const pages: PageRoute[] = [
  { pattern: '/holdings', render: renderHoldings }
]
