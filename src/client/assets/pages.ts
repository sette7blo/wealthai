import type { PageRoute } from '../app/pages.js'
import { renderAsset } from './page.js'

export const pages: PageRoute[] = [
  { pattern: '/assets/:id', render: renderAsset }
]
