// One sector list for every source: the 11 GICS sectors. Nasdaq, TMX and
// Morningstar each name sectors their own way; their names are translated
// here, so the allocation never shows one sector twice. Pure.
// instruction.md 5. Shared by the asset service and migration 7.

export const SECTORS = [
  'Communication Services', 'Consumer Discretionary', 'Consumer Staples', 'Energy', 'Financials',
  'Health Care', 'Industrials', 'Information Technology', 'Materials', 'Real Estate', 'Utilities'
]

const ALIASES = {
  // Nasdaq
  'basic materials': 'Materials',
  finance: 'Financials',
  technology: 'Information Technology',
  telecommunications: 'Communication Services',
  'capital goods': 'Industrials',
  transportation: 'Industrials',
  'consumer durables': 'Consumer Discretionary',
  'consumer services': 'Consumer Discretionary',
  'consumer non-durables': 'Consumer Staples',
  'public utilities': 'Utilities',
  // Morningstar (TMX's ETF data, many fund sites)
  'financial services': 'Financials',
  'consumer cyclical': 'Consumer Discretionary',
  'consumer defensive': 'Consumer Staples',
  healthcare: 'Health Care',
  // TMX stocks
  mining: 'Materials',
  'life sciences': 'Health Care',
  'communications and media': 'Communication Services',
  'industrial products and services': 'Industrials',
  'utilities and pipelines': 'Utilities',
  // Common spellings
  'information technology': 'Information Technology',
  it: 'Information Technology',
  tech: 'Information Technology',
  financial: 'Financials',
  banks: 'Financials',
  material: 'Materials',
  telecom: 'Communication Services',
  'telecommunication services': 'Communication Services',
  'health': 'Health Care',
  'real-estate': 'Real Estate'
}

const key = (name) => String(name).trim().toLowerCase().replace(/\s*&\s*/g, ' and ').replace(/\s+/g, ' ')
const CANONICAL = new Map(SECTORS.map((sector) => [key(sector), sector]))

// The GICS name for a sector, or null when the name is not known.
export function gicsSector(name) {
  if (name === null || name === undefined || !String(name).trim()) return null
  const wanted = key(name)
  return CANONICAL.get(wanted) ?? ALIASES[wanted] ?? null
}

// What to store: the GICS name when known, else the name as given.
export function normaliseSector(name) {
  if (name === null || name === undefined || !String(name).trim()) return null
  return gicsSector(name) ?? String(name).trim()
}
