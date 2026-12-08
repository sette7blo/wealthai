export interface PrimaryRoute {
  path: string
  label: string
}

// The primary destinations, in navigation order. Each feature owns the
// routes below its path (for example /transactions/import).
export const PRIMARY_ROUTES: PrimaryRoute[] = [
  { path: '/', label: 'Overview' },
  { path: '/holdings', label: 'Holdings' },
  { path: '/transactions', label: 'Activity' },
  { path: '/accounts', label: 'Accounts' },
  { path: '/settings', label: 'Settings' }
]

// Pages under another path that belong to a destination.
const OWNERS: Record<string, string> = { '/assets': '/holdings' }

// Maps any path to the primary destination that owns it.
export function primaryRouteFor(path: string): PrimaryRoute {
  const clean = path.replace(/\/+$/, '') || '/'
  const owner = Object.entries(OWNERS).find(([prefix]) => clean === prefix || clean.startsWith(`${prefix}/`))?.[1]
  const target = owner ?? clean
  return PRIMARY_ROUTES.find((route) => route.path !== '/' && (target === route.path || target.startsWith(`${route.path}/`))) ?? PRIMARY_ROUTES[0]
}
