import type { PageRoute } from '../app/pages.js'
import { renderLetter } from './letter-page.js'

export const pages: PageRoute[] = [
  { pattern: '/letters', render: renderLetter },
  { pattern: '/letters/:year', render: renderLetter }
]
