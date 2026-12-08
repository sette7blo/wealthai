// Assets: what can be held, and where its price comes from. Adding one from
// Yahoo or CoinGecko fills its name, kind and currency from the source; a
// manual asset is described by hand and priced by hand. instruction.md 5.
import { createAssetRepository } from '../db/repositories/assets.js'
import { currencyCode, oneOf, text } from '../shared/fields.js'
import { httpError } from '../shared/http.js'

export const ASSET_KINDS = ['stock', 'etf', 'crypto', 'fund', 'bond', 'commodity', 'other']
export const PROVIDERS = ['yahoo', 'coingecko', 'manual']

export function toAsset(row) {
  return {
    id: Number(row.id),
    symbol: row.symbol,
    name: row.name,
    kind: row.kind,
    currency: row.currency,
    provider: row.provider,
    providerId: row.provider_id,
    isin: row.isin ?? null,
    country: row.country ?? null,
    sector: row.sector ?? null
  }
}

function details(input, current = {}) {
  return {
    isin: input.isin === undefined ? current.isin ?? null : text(input.isin, 'isin', { max: 12 })?.toUpperCase() ?? null,
    country: input.country === undefined ? current.country ?? null : text(input.country, 'country', { max: 60 }),
    sector: input.sector === undefined ? current.sector ?? null : text(input.sector, 'sector', { max: 60 })
  }
}

export function createAssetService(db, { describe, countTransactions, onCreated = () => {} }) {
  const repository = createAssetRepository(db)

  const listAssets = () => repository.list().map(toAsset)
  const rows = () => repository.list()
  const getRow = (id) => repository.get(id)

  function getAsset(id) {
    const row = repository.get(id)
    if (!row) throw httpError('Asset not found', 404)
    return toAsset(row)
  }

  // Assets whose symbol, source id or ISIN is this text (for imports).
  const findBySymbol = (symbol) => repository.findBySymbol(String(symbol ?? '').trim()).map(toAsset)

  async function createAsset(input = {}) {
    const provider = oneOf(input.provider ?? 'manual', 'provider', PROVIDERS)
    let asset
    if (provider === 'manual') {
      const symbol = text(input.symbol, 'symbol', { max: 40, required: true }).toUpperCase()
      asset = {
        provider, providerId: symbol, symbol,
        name: text(input.name, 'name', { max: 120, required: true }),
        kind: oneOf(input.kind ?? 'other', 'kind', ASSET_KINDS),
        currency: currencyCode(input.currency)
      }
    } else {
      const providerId = text(input.providerId, 'providerId', { max: 80, required: true })
      const existing = repository.findBySource(provider, providerId)
      if (existing) throw Object.assign(httpError(`${existing.symbol} is already added`, 409), { assetId: Number(existing.id) })
      const currency = provider === 'coingecko' ? currencyCode(input.currency ?? 'USD') : undefined
      const found = await describe(provider, providerId, currency)
      asset = { provider, providerId, symbol: found.symbol, name: found.name, kind: input.kind ? oneOf(input.kind, 'kind', ASSET_KINDS) : found.kind, currency: found.currency }
    }
    if (repository.findBySource(asset.provider, asset.providerId)) throw httpError(`${asset.symbol} is already added`, 409)
    const row = repository.insert({ ...asset, ...details(input) })
    onCreated(Number(row.id))
    return toAsset(row)
  }

  function updateAsset(id, input = {}) {
    const current = getAsset(id)
    return toAsset(repository.update(id, {
      symbol: input.symbol === undefined ? current.symbol : text(input.symbol, 'symbol', { max: 40, required: true }).toUpperCase(),
      name: input.name === undefined ? current.name : text(input.name, 'name', { max: 120, required: true }),
      kind: input.kind === undefined ? current.kind : oneOf(input.kind, 'kind', ASSET_KINDS),
      ...details(input, current)
    }))
  }

  function deleteAsset(id) {
    getAsset(id)
    if (countTransactions(id) > 0) throw httpError('This asset has transactions. Delete them first.', 409)
    repository.remove(id)
  }

  const unprofiled = () => repository.unprofiled()
  const fillProfile = (id, profile) => repository.fillProfile(id, profile)

  return { listAssets, rows, getRow, getAsset, findBySymbol, createAsset, updateAsset, deleteAsset, unprofiled, fillProfile }
}
