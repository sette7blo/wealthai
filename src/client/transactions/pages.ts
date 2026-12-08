import type { PageRoute } from '../app/pages.js'
import { renderImport } from './import-page.js'
import { renderActivity } from './page.js'

export const pages: PageRoute[] = [
  { pattern: '/transactions', render: renderActivity },
  { pattern: '/transactions/import', render: renderImport }
]
