// Canadian ETFs' sector and region splits from TMX Money: one keyless request
// answers for every ETF listed in Canada. Sectors are Morningstar's names,
// made GICS here; regions are kept as named. A split that cannot describe the
// fund (leverage, a fund of funds) is kept with the reason it is not used.
// instruction.md 9.13.
import { fetchJson } from './fetch-json.js'
import { gicsSector } from '../shared/sectors.js'

const AGENT = { 'User-Agent': 'wealthai (self-hosted portfolio tracker)' }
const QUERY = '{ getETFs { symbol sectors { name percent } regions { name percent } } }'
const MAX_ROWS = 40
export const MAX_OTHER = 20
export const TOTAL_RANGE = [98, 102]

// [{ name, percent }] -> [{ name, weight }], one row per name, rounded.
function rows(list, rename) {
  const merged = new Map()
  for (const entry of (Array.isArray(list) ? list : []).slice(0, MAX_ROWS)) {
    const raw = typeof entry?.name === 'string' ? entry.name.trim().slice(0, 80) : ''
    const weight = Number(entry?.percent)
    if (!raw || !Number.isFinite(weight)) continue
    const name = rename(raw)
    merged.set(name, (merged.get(name) ?? 0) + weight)
  }
  return [...merged].map(([name, weight]) => ({ name, weight: Math.round(weight * 100) / 100 })).sort((a, b) => b.weight - a.weight)
}

const sum = (list) => list.reduce((total, row) => total + row.weight, 0)

// Why a split cannot be used, or null: a negative weight (leverage, shorts,
// hedges), too much it cannot name, or weights that do not make 100%.
export function splitProblem({ sectors, countries }) {
  const all = [...sectors, ...countries]
  if (all.some((row) => row.weight < 0)) return 'negative'
  for (const list of [sectors, countries]) {
    if (!list.length) continue
    if ((list.find((row) => row.name === 'Other')?.weight ?? 0) > MAX_OTHER) return 'other'
    const total = sum(list)
    if (total < TOTAL_RANGE[0] || total > TOTAL_RANGE[1]) return 'total'
  }
  return null
}

export function parseTmxEtf(entry) {
  const sectors = rows(entry?.sectors, (name) => gicsSector(name) ?? 'Other')
  const countries = rows(entry?.regions, (name) => (/^other$/i.test(name) ? 'Other' : name))
  if (!sectors.length && !countries.length) return null
  const split = { sectors, countries }
  return { ...split, reason: splitProblem(split) }
}

// ticker ("HHIS", "BBD.B") -> { sectors, countries, reason }
export function createEtfSplitProvider(fetchImpl = fetch) {
  async function all() {
    const answer = await fetchJson(fetchImpl, 'TMX Money', 'https://app-money.tmx.com/graphql', { ...AGENT, 'Content-Type': 'application/json' }, { method: 'POST', body: JSON.stringify({ query: QUERY }) })
    const list = answer?.data?.getETFs
    if (!Array.isArray(list)) throw Object.assign(new Error('TMX Money: no ETF list in the answer'), { statusCode: 502 })
    const splits = new Map()
    for (const entry of list) {
      const symbol = typeof entry?.symbol === 'string' ? entry.symbol.trim().toUpperCase() : ''
      const split = symbol ? parseTmxEtf(entry) : null
      if (split) splits.set(symbol, split)
    }
    return splits
  }
  return { all }
}
