// The owner's limits on an asset and the moments they dismissed
// (instruction.md 9.21).
export function createMomentRepository(db) {
  const limits = () => db.prepare('SELECT asset_id, price_below, price_above, share_above FROM asset_limits').all()
  const limitsOf = (assetId) => db.prepare('SELECT price_below, price_above, share_above FROM asset_limits WHERE asset_id = ?').get(assetId) ?? null
  const saveLimits = ({ assetId, priceBelow, priceAbove, shareAbove }) => db.prepare('INSERT OR REPLACE INTO asset_limits (asset_id, price_below, price_above, share_above) VALUES (?, ?, ?, ?)').run(assetId, priceBelow, priceAbove, shareAbove)
  const removeLimits = (assetId) => db.prepare('DELETE FROM asset_limits WHERE asset_id = ?').run(assetId)

  const dismissed = () => db.prepare('SELECT key, crossing FROM dismissed_moments').all()
  const dismiss = ({ key, assetId, crossing, date }) => db.prepare('INSERT OR IGNORE INTO dismissed_moments (key, asset_id, crossing, dismissed_on) VALUES (?, ?, ?, ?)').run(key, assetId, crossing ? 1 : 0, date)
  const restore = (key) => db.prepare('DELETE FROM dismissed_moments WHERE key = ?').run(key)

  return { limits, limitsOf, saveLimits, removeLimits, dismissed, dismiss, restore }
}
