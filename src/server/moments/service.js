// The moments worth telling the owner about, the ones they dismissed, and the
// limits they set on an asset. Read afresh each time; only limits and
// dismissals are stored. instruction.md 9.21.
import { createMomentRepository } from '../db/repositories/moments.js'
import { httpError } from '../shared/http.js'
import { cards, crossings, gaps, occasions } from './rules.js'

const FIELDS = ['priceBelow', 'priceAbove', 'shareAbove']
const KEYS_MAX = 200

// assets(): every asset as rules.js reads it; assetExists(id).
export function createMomentService(db, { assets, assetExists, largestShare = () => null, marginWanted = () => 0, today }) {
  const repository = createMomentRepository(db)
  const toLimits = (row) => ({ priceBelow: row?.price_below ?? null, priceAbove: row?.price_above ?? null, shareAbove: row?.share_above ?? null })
  const crossable = (rows) => crossings({ assets: rows, limits: new Map(repository.limits().map((row) => [Number(row.asset_id), toLimits(row)])), largestShare: largestShare(), marginWanted: marginWanted() })

  function found() {
    const rows = assets()
    return [...crossable(rows).filter((entry) => entry.crossed), ...occasions({ assets: rows, today: today() })]
  }

  const list = () => cards(found(), new Set(repository.dismissed().map((row) => row.key)))

  // What each holding lacks, dismissed or not, for Omaha: Map id -> kinds.
  const missing = () => new Map(assets().map((asset) => [asset.id, gaps(asset, today()).map((gap) => gap.kind)]).filter(([, kinds]) => kinds.length))

  // Only what is there now can be dismissed.
  function dismiss(input = {}) {
    const { keys } = input
    if (!Array.isArray(keys) || !keys.length || keys.length > KEYS_MAX || !keys.every((key) => typeof key === 'string')) throw httpError('keys must be the keys of the cards to dismiss', 400)
    const wanted = new Set(keys)
    for (const entry of found()) if (wanted.has(entry.key)) repository.dismiss({ key: entry.key, assetId: entry.asset.id, crossing: entry.crossed === true, date: today() })
  }

  // After prices or limits change: a dismissed crossing that went back, or
  // whose limit is gone, can be told again.
  function rearm() {
    const waiting = repository.dismissed().filter((row) => row.crossing)
    if (!waiting.length) return
    const now = new Map(crossable(assets()).map((entry) => [entry.key, entry]))
    for (const { key } of waiting) if (!now.has(key) || now.get(key).back) repository.restore(key)
  }

  function requireAsset(assetId) {
    if (!assetExists(assetId)) throw httpError('Asset not found', 404)
  }

  function limits(assetId) {
    requireAsset(assetId)
    return toLimits(repository.limitsOf(assetId))
  }

  // Replaces the asset's limits; one left out or null is none.
  function setLimits(assetId, input = {}) {
    requireAsset(assetId)
    const values = Object.fromEntries(FIELDS.map((name) => {
      const value = input[name] ?? null
      if (value !== null && (typeof value !== 'number' || !Number.isFinite(value) || value <= 0)) throw httpError(`${name} must be a number above 0, or null`, 400)
      return [name, value]
    }))
    if (values.shareAbove !== null && values.shareAbove >= 1) throw httpError('shareAbove must be below 1 (0.2 is 20%)', 400)
    if (values.priceBelow !== null && values.priceAbove !== null && values.priceBelow >= values.priceAbove) throw httpError('priceBelow must be lower than priceAbove', 400)
    if (FIELDS.every((name) => values[name] === null)) repository.removeLimits(assetId)
    else repository.saveLimits({ assetId, ...values })
    rearm()
    return limits(assetId)
  }

  return { list, missing, dismiss, rearm, limits, setLimits }
}
