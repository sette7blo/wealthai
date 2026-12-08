import type { PageRoute } from '../app/pages.js'
import { renderOverview } from './page.js'

export const pages: PageRoute[] = [
  { pattern: '/', render: renderOverview }
]
