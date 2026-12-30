import './styles/tokens.css'
import './styles/base.css'
import './styles/controls.css'
import './styles/shell.css'
import '../shared/page.css'
import '../shared/wealth.css'
import '../overview/styles.css'
import '../holdings/styles.css'
import '../assets/styles.css'
import '../transactions/styles.css'
import '../accounts/styles.css'
import '../settings/styles.css'
import '../adviser/styles.css'
import '../adviser/letter.css'

import { loadCapabilities } from './capabilities.js'
import type { PageRoute } from './pages.js'
import { mountShell } from './shell.js'
import { startTheme } from './theme.js'
import { mountAdviserDock } from '../adviser/dock.js'
import { pages as accountPages } from '../accounts/pages.js'
import { pages as adviserPages } from '../adviser/pages.js'
import { pages as assetPages } from '../assets/pages.js'
import { pages as holdingPages } from '../holdings/pages.js'
import { pages as overviewPages } from '../overview/pages.js'
import { pages as settingsPages } from '../settings/pages.js'
import { pages as transactionPages } from '../transactions/pages.js'

// Each feature exports its pages from pages.ts; this is the only
// place features are mounted.
const pages: PageRoute[] = [
  ...overviewPages,
  ...holdingPages,
  ...assetPages,
  ...transactionPages,
  ...accountPages,
  ...adviserPages,
  ...settingsPages
]

const root = document.querySelector<HTMLElement>('#app')

if (!root) {
  throw new Error('Wealthai app root was not found')
}

startTheme()
void loadCapabilities().then((capabilities) => {
  mountShell(root, { capabilities, pages })
  if (capabilities.adviser) mountAdviserDock(document.body)
})
