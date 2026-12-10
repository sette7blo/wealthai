import { inTransaction } from '../transaction.js'

// An ETF or fund's split by sector and by country, its largest holdings, and
// when it was read.
export function createBreakdownRepository(db) {
  function weights(assetId) {
    return db.prepare('SELECT dimension, name, weight FROM asset_breakdown_weights WHERE asset_id = ? ORDER BY weight DESC, name').all(assetId)
  }

  const holdings = (assetId) => db.prepare('SELECT name, symbol, weight FROM asset_breakdown_holdings WHERE asset_id = ? ORDER BY position').all(assetId)

  const get = (assetId) => {
    const row = db.prepare('SELECT asset_id, as_of, source, updated_at FROM asset_breakdowns WHERE asset_id = ?').get(assetId)
    return row ? { ...row, weights: weights(assetId), holdings: holdings(assetId) } : null
  }

  // Every saved split at once, for the allocation.
  function all() {
    const byAsset = new Map()
    for (const row of db.prepare('SELECT asset_id, as_of, source, updated_at FROM asset_breakdowns').all()) byAsset.set(Number(row.asset_id), { ...row, weights: [], holdings: [] })
    for (const row of db.prepare('SELECT asset_id, dimension, name, weight FROM asset_breakdown_weights').all()) byAsset.get(Number(row.asset_id))?.weights.push(row)
    for (const row of db.prepare('SELECT asset_id, name, symbol, weight FROM asset_breakdown_holdings ORDER BY asset_id, position').all()) byAsset.get(Number(row.asset_id))?.holdings.push(row)
    return byAsset
  }

  function save(assetId, { asOf, source, weights: entries, holdings: listed = [] }) {
    inTransaction(db, () => {
      db.prepare('DELETE FROM asset_breakdowns WHERE asset_id = ?').run(assetId)
      db.prepare("INSERT INTO asset_breakdowns (asset_id, as_of, source, updated_at) VALUES (?, ?, ?, datetime('now'))").run(assetId, asOf, source)
      const insert = db.prepare('INSERT INTO asset_breakdown_weights (asset_id, dimension, name, weight) VALUES (?, ?, ?, ?)')
      for (const entry of entries) insert.run(assetId, entry.dimension, entry.name, entry.weight)
      const holding = db.prepare('INSERT INTO asset_breakdown_holdings (asset_id, position, name, symbol, weight) VALUES (?, ?, ?, ?, ?)')
      listed.forEach((entry, index) => holding.run(assetId, index + 1, entry.name, entry.symbol, entry.weight))
    })
    return get(assetId)
  }

  const remove = (assetId) => db.prepare('DELETE FROM asset_breakdowns WHERE asset_id = ?').run(assetId).changes > 0

  return { get, all, save, remove }
}
