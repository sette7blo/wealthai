import type { PageRoute } from '../app/pages.js'
import { renderOverview } from './page.js'
import { renderIncome } from './income-page.js'
import { renderResults } from './results.js'

export const pages: PageRoute[] = [
  { pattern: '/', render: renderOverview },
  { pattern: '/results', render: renderResults },
  { pattern: '/income', render: renderIncome }
]
