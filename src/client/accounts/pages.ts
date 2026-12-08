import type { PageRoute } from '../app/pages.js'
import { renderAccounts } from './page.js'

export const pages: PageRoute[] = [
  { pattern: '/accounts', render: renderAccounts }
]
