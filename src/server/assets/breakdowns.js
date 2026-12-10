// An ETF or fund's split by sector and country: read, saved and cleared by
// the owner, by hand or from a fact sheet the Adviser read. The allocation
// spreads the fund's value over it. instruction.md 5.
import { createBreakdownRepository } from '../db/repositories/breakdowns.js'
import { isoDate, text } from '../shared/fields.js'
import { httpError } from '../shared/http.js'
import { countryName } from '../shared/countries.js'
import { gicsSector } from '../shared/sectors.js'

export const OTHER = 'Other'
export const BREAKDOWN_KINDS = new Set(['etf', 'fund'])
const MAX_ROWS = 60

export function toBreakdown(row) {
  if (!row) return null
  const pick = (dimension) => row.weights.filter((entry) => entry.dimension === dimension).map((entry) => ({ name: entry.name, weight: Number(entry.weight) }))
  return { asOf: row.as_of ?? null, source: row.source ?? null, updatedAt: row.updated_at, sectors: pick('sector'), countries: pick('country') }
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
    if (!sectors.length && !countries.length) throw httpError('Give at least one sector or country weight', 400)
    const asOf = input.asOf ? isoDate(input.asOf, 'asOf') : null
    const source = text(input.source, 'source', { max: 500 })
    return toBreakdown(repository.save(id, {
      asOf, source,
      weights: [...sectors.map((entry) => ({ ...entry, dimension: 'sector' })), ...countries.map((entry) => ({ ...entry, dimension: 'country' }))]
    }))
  }

  function deleteBreakdown(id) {
    fund(id)
    repository.remove(id)
  }

  // asset id -> { sectors, countries } in effect: the owner's, else the
  // market's when usable.
  function allBreakdowns() {
    const result = new Map()
    for (const [id, split] of marketSplits()) if (!split.reason) result.set(id, split)
    for (const [id, row] of repository.all()) result.set(id, toBreakdown(row))
    return result
  }

  return { getBreakdown, saveBreakdown, deleteBreakdown, allBreakdowns }
}
