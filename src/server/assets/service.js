// Assets: what can be held, and where its price comes from. Adding one from
// Yahoo or CoinGecko fills its name, kind and currency from the source; a
// manual asset is described by hand and priced by hand. instruction.md 5.
import { createAssetRepository } from '../db/repositories/assets.js'
import { createValueEstimateRepository } from '../db/repositories/value-estimates.js'
import { inTransaction } from '../db/transaction.js'
import { amount, currencyCode, oneOf, text } from '../shared/fields.js'
import { httpError } from '../shared/http.js'
import { normaliseSector } from '../shared/sectors.js'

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
    sector: row.sector ?? null,
    website: row.website ?? null,
    // The owner's own value per share, in the asset's currency, and why they
    // own it. Wealthai never estimates a value itself.
    valueEstimate: row.value_estimate ?? null,
    valueEstimateDate: row.value_estimate_date ?? null,
    // The day the owner last said it still holds, since it was set.
    valueConfirmedDate: row.value_confirmed_date ?? null,
    thesis: row.thesis ?? null,
    // A fund's yearly fee in percent, already in its price. instruction.md 9.13.
    mer: row.mer ?? null,
    // On the watchlist since that day. instruction.md 9.11.
    watched: Boolean(row.watched_since),
    watchedSince: row.watched_since ?? null,
    // Versioned so a browser drops its cached copy when the logo changes.
    logo: row.logo_at ? `/api/assets/${row.id}/logo?v=${encodeURIComponent(row.logo_at)}` : null
  }
}

// A site's address, kept as its bare host: "https://www.amazon.com/" is
// "amazon.com". Anything that is not a plain public host name is refused.
export function websiteHost(value) {
  if (value === null || value === undefined || value === '') return null
  const textValue = String(value).trim().toLowerCase()
  let host
  try {
    host = new URL(/^[a-z]+:\/\//.test(textValue) ? textValue : `https://${textValue}`).hostname
  } catch {
    return undefined
  }
  host = host.replace(/^www\./, '')
  return /^(?=.{4,100}$)([a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(host) ? host : undefined
}

function details(input, current = {}) {
  return {
    isin: input.isin === undefined ? current.isin ?? null : text(input.isin, 'isin', { max: 12 })?.toUpperCase() ?? null,
    country: input.country === undefined ? current.country ?? null : text(input.country, 'country', { max: 60 }),
    sector: input.sector === undefined ? current.sector ?? null : normaliseSector(text(input.sector, 'sector', { max: 60 })),
    website: input.website === undefined ? current.website ?? null : (() => {
      const host = websiteHost(input.website)
      if (host === undefined) throw httpError('website must be a site address, like amazon.com', 400)
      return host
    })()
  }
}

// A new estimate is dated today; clearing it clears the date.
function ownerNotes(input, current, day) {
  let valueEstimate = current.valueEstimate
  let { valueEstimateDate, valueConfirmedDate } = current
  if (input.valueEstimate !== undefined) {
    valueEstimate = input.valueEstimate === null || input.valueEstimate === '' ? null : amount(input.valueEstimate, 'valueEstimate')
    if (valueEstimate === 0) throw httpError('valueEstimate must be more than 0', 400)
    if (valueEstimate !== current.valueEstimate) {
      valueEstimateDate = valueEstimate === null ? null : day
      valueConfirmedDate = null
    }
  }
  const thesis = input.thesis === undefined ? current.thesis : text(input.thesis, 'thesis', { max: 2000 })
  return { valueEstimate, valueEstimateDate, valueConfirmedDate, thesis }
}

// A fund's MER in percent a year: 0 to 10, or cleared.
export function merPercent(value, current = null) {
  if (value === undefined) return current
  if (value === null || value === '') return null
  const mer = Number(value)
  if (!Number.isFinite(mer) || mer < 0 || mer > 10) throw httpError('mer must be a percent from 0 to 10', 400)
  return Math.round(mer * 10000) / 10000
}

// Watching keeps the day it started; unwatching forgets it.
function watching(input, current) {
  if (input.watched === undefined) return current.watchedSince
  if (typeof input.watched !== 'boolean') throw httpError('watched must be true or false', 400)
  return input.watched ? current.watchedSince ?? new Date().toISOString().slice(0, 10) : null
}

export function createAssetService(db, { describe, countTransactions, onCreated = () => {}, onWebsiteChanged = () => {}, onWatched = () => {}, onCurrencyChanged = () => {}, priceOf = () => null, today = () => new Date().toISOString().slice(0, 10) }) {
  const repository = createAssetRepository(db)
  const values = createValueEstimateRepository(db)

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

  // A coin is priced by CoinGecko in any currency: it may change while no
  // transaction was valued in the old one. A stock's is its listing's.
  function priceCurrency(input, current) {
    if (input.currency === undefined) return current.currency
    const code = currencyCode(input.currency)
    if (code === current.currency) return code
    if (current.provider !== 'coingecko') throw httpError('Only a coin\'s price currency can be changed', 400)
    if (countTransactions(current.id) > 0) throw httpError('This coin has transactions in its currency. Delete them first to change it.', 409)
    return code
  }

  function updateAsset(id, input = {}) {
    const current = getAsset(id)
    const currency = priceCurrency(input, current)
    const changed = currency !== current.currency
    const notes = ownerNotes(input, current, today())
    // Your value per share was in the old currency.
    if (changed) Object.assign(notes, { valueEstimate: null, valueEstimateDate: null, valueConfirmedDate: null })
    const price = notes.valueEstimate === current.valueEstimate ? null : priceOf(id)
    const save = (fields) => inTransaction(db, () => {
      if (notes.valueEstimate !== current.valueEstimate) values.save(id, { date: today(), action: notes.valueEstimate === null ? 'removed' : 'set', value: notes.valueEstimate, price, currency: current.currency })
      return repository.update(id, fields)
    })
    const updated = toAsset(save({
      symbol: input.symbol === undefined ? current.symbol : text(input.symbol, 'symbol', { max: 40, required: true }).toUpperCase(),
      name: input.name === undefined ? current.name : text(input.name, 'name', { max: 120, required: true }),
      kind: input.kind === undefined ? current.kind : oneOf(input.kind, 'kind', ASSET_KINDS),
      ...details(input, current),
      currency,
      ...notes,
      watchedSince: watching(input, current),
      mer: merPercent(input.mer, current.mer)
    }))
    if (changed) onCurrencyChanged(id)
    // A newly watched asset needs its dates and figures now, not next week.
    if (updated.watched && !current.watched) onWatched(id)
    // A new site means a new logo: look again, now.
    if (updated.website !== current.website) {
      repository.forgetLogo(id)
      onWebsiteChanged(id)
      return getAsset(id)
    }
    return updated
  }

  // The owner looked again and the value still holds.
  function confirmValue(id) {
    const asset = getAsset(id)
    if (asset.valueEstimate === null) throw httpError('There is no value to confirm', 409)
    const date = today()
    const price = priceOf(id)
    inTransaction(db, () => {
      // Set today, it already stands.
      if (asset.valueEstimateDate !== date) values.save(id, { date, action: 'confirmed', value: asset.valueEstimate, price, currency: asset.currency })
      repository.confirmValue(id, date)
    })
    return getAsset(id)
  }

  // Newest first.
  const valueHistory = (id) => values.list(id).map(({ date, action, value, price, currency }) => ({ date, action, value, price, currency }))

  function deleteAsset(id) {
    getAsset(id)
    if (countTransactions(id) > 0) throw httpError('This asset has transactions. Delete them first.', 409)
    repository.remove(id)
  }

  const unprofiled = () => repository.unprofiled()
  const fillProfile = (id, profile) => repository.fillProfile(id, { ...profile, sector: normaliseSector(profile.sector) })
  const unlogoed = () => repository.unlogoed()
  const saveLogo = (id, logo) => repository.saveLogo(id, logo)

  function getLogo(id) {
    getAsset(id)
    const found = repository.logo(id)
    if (!found) throw httpError('No logo for this asset', 404)
    return found
  }

  return { listAssets, rows, getRow, getAsset, findBySymbol, createAsset, updateAsset, confirmValue, valueHistory, deleteAsset, unprofiled, fillProfile, unlogoed, saveLogo, getLogo }
}
