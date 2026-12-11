// An ETF or fund's split by sector and country, and its largest holdings:
// read, saved and cleared by the owner, by hand or from a fact sheet the
// Adviser read. The allocation spreads the fund's value over the split; What you own >
// Underlying sees through it to the holdings. instruction.md 5.
import { createBreakdownRepository } from '../db/repositories/breakdowns.js'
import { isoDate, text } from '../shared/fields.js'
import { httpError } from '../shared/http.js'
import { countryName } from '../shared/countries.js'
import { gicsSector } from '../shared/sectors.js'

export const OTHER = 'Other'
export const BREAKDOWN_KINDS = new Set(['etf', 'fund'])
const MAX_ROWS = 60
export const MAX_HOLDINGS = 25

export function toBreakdown(row) {
  if (!row) return null
  const pick = (dimension) => row.weights.filter((entry) => entry.dimension === dimension).map((entry) => ({ name: entry.name, weight: Number(entry.weight) }))
  const holdings = (row.holdings ?? []).map((entry) => ({ name: entry.name, symbol: entry.symbol ?? null, weight: Number(entry.weight) }))
  return { asOf: row.as_of ?? null, source: row.source ?? null, updatedAt: row.updated_at, sectors: pick('sector'), countries: pick('country'), holdings }
}

// Rows of { name, weight }: names made canonical, the same name added up.
// A sector outside the 11 GICS names is "Other".
export function cleanWeights(list, dimension) {
  if (list === undefined || list === null) return []
  if (!Array.isArray(list)) throw httpError(`${dimension} must be a list`, 400)
  if (list.length > MAX_ROWS) throw httpError(`${dimension} has more than ${MAX_ROWS} rows`, 400)
  const merged = new Map()
  for (const entry of list) {
    const raw = text(entry?.name, `${dimension} name`, { max: 80, required: true })
    const name = dimension === 'sectors' ? gicsSector(raw) ?? OTHER : countryName(raw)
    const weight = Number(entry?.weight)
    if (!Number.isFinite(weight) || weight < 0 || weight > 100) throw httpError(`The weight of ${raw} must be between 0 and 100`, 400)
    if (weight === 0) continue
    merged.set(name, Math.round(((merged.get(name) ?? 0) + weight) * 100) / 100)
  }
  const total = [...merged.values()].reduce((sum, weight) => sum + weight, 0)
  if (total > 101) throw httpError(`The ${dimension} add up to ${Math.round(total * 10) / 10}%, more than 100%`, 400)
  return [...merged].map(([name, weight]) => ({ name, weight })).sort((a, b) => b.weight - a.weight)
}

// Rows of { name, symbol, weight }, in the fact sheet's order. A ticker is
// kept as given, upper case; the same name twice is one row.
export function cleanHoldings(list) {
  if (list === undefined || list === null) return []
  if (!Array.isArray(list)) throw httpError('holdings must be a list', 400)
  if (list.length > MAX_HOLDINGS) throw httpError(`holdings has more than ${MAX_HOLDINGS} rows`, 400)
  const merged = new Map()
  for (const entry of list) {
    const name = text(entry?.name, 'holding name', { max: 80, required: true })
    const symbol = text(entry?.symbol, 'holding ticker', { max: 20 })?.toUpperCase() || null
    const weight = Number(entry?.weight)
    if (!Number.isFinite(weight) || weight < 0 || weight > 100) throw httpError(`The weight of ${name} must be between 0 and 100`, 400)
    if (weight === 0) continue
    const key = name.toLowerCase()
    const current = merged.get(key)
    merged.set(key, { name: current?.name ?? name, symbol: current?.symbol ?? symbol, weight: Math.round(((current?.weight ?? 0) + weight) * 100) / 100 })
  }
  const rows = [...merged.values()]
  const total = rows.reduce((sum, entry) => sum + entry.weight, 0)
  if (total > 101) throw httpError(`The holdings add up to ${Math.round(total * 10) / 10}%, more than 100%`, 400)
  return rows
}

// The market's split as the client sees it: weights, when it was fetched,
// and why it is not used (null when it is).
const toMarket = (split) => (split ? { source: split.source, fetchedAt: split.fetchedAt, reason: split.reason, sectors: split.sectors, countries: split.countries } : null)

// marketSplits(): asset id -> a TSX ETF's split from market data. The owner's
// split always wins; the market's is used only when it passed its checks.
export function createBreakdownService(db, { getAsset, marketSplits = () => new Map() }) {
  const repository = createBreakdownRepository(db)

  function fund(id) {
    const asset = getAsset(id)
    if (!BREAKDOWN_KINDS.has(asset.kind)) throw httpError('Only an ETF or a fund has a sector and country split', 400)
    return asset
  }

  function getBreakdown(id) {
    fund(id)
    return { breakdown: toBreakdown(repository.get(id)), market: toMarket(marketSplits().get(id)) }
  }

  function saveBreakdown(id, input = {}) {
    fund(id)
    const sectors = cleanWeights(input.sectors, 'sectors')
    const countries = cleanWeights(input.countries, 'countries')
    const holdings = cleanHoldings(input.holdings)
    if (!sectors.length && !countries.length && !holdings.length) throw httpError('Give at least one sector, country or holding weight', 400)
    const asOf = input.asOf ? isoDate(input.asOf, 'asOf') : null
    const source = text(input.source, 'source', { max: 500 })
    return toBreakdown(repository.save(id, {
      asOf, source, holdings,
      weights: [...sectors.map((entry) => ({ ...entry, dimension: 'sector' })), ...countries.map((entry) => ({ ...entry, dimension: 'country' }))]
    }))
  }

  function deleteBreakdown(id) {
    fund(id)
    repository.remove(id)
  }

  // asset id -> { sectors, countries, holdings } in effect, list by list: the
  // owner's sectors or countries when they have weights, else the market's
  // when usable, so a fact sheet without countries keeps TMX's. Holdings are
  // only ever the owner's.
  function allBreakdowns() {
    const market = new Map([...marketSplits()].filter(([, split]) => !split.reason))
    const result = new Map(market)
    for (const [id, row] of repository.all()) {
      const owner = toBreakdown(row)
      const fallback = market.get(id)
      result.set(id, {
        ...owner,
        sectors: owner.sectors.length ? owner.sectors : fallback?.sectors ?? [],
        countries: owner.countries.length ? owner.countries : fallback?.countries ?? []
      })
    }
    return result
  }

  return { getBreakdown, saveBreakdown, deleteBreakdown, allBreakdowns }
}
