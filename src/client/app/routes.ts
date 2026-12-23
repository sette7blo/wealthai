export interface PrimaryRoute {
  path: string
  label: string
  // Set-up pages: in the sidebar's lower group, not in the phone's tab bar.
  setup?: boolean
}

// The primary destinations, in navigation order: what is checked often
// first, then set-up. Each feature owns the routes below its path (for
// example /transactions/import). instruction.md 10.
export const PRIMARY_ROUTES: PrimaryRoute[] = [
  { path: '/', label: 'Overview' },
  { path: '/holdings', label: 'Holdings' },
  { path: '/watchlist', label: 'Watchlist' },
  { path: '/income', label: 'Income' },
  { path: '/transactions', label: 'Activity' },
  { path: '/accounts', label: 'Accounts', setup: true },
  { path: '/settings', label: 'Settings', setup: true }
]

// Pages under another path that belong to a destination.
const OWNERS: Record<string, string> = { '/assets': '/holdings', '/results': '/', '/letters': '/', '/compare': '/watchlist' }

// Maps any path to the primary destination that owns it.
export function primaryRouteFor(path: string): PrimaryRoute {
  const clean = path.replace(/\/+$/, '') || '/'
  const owner = Object.entries(OWNERS).find(([prefix]) => clean === prefix || clean.startsWith(`${prefix}/`))?.[1]
  const target = owner ?? clean
  return PRIMARY_ROUTES.find((route) => route.path !== '/' && (target === route.path || target.startsWith(`${route.path}/`))) ?? PRIMARY_ROUTES[0]
}
