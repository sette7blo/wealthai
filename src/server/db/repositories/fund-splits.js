import { inTransaction } from '../transaction.js'

// A TSX ETF's split as the market gives it, kept by market data.
export function createFundSplitRepository(db) {
  function replace(assetId, { sectors, countries, reason }, source, fetchedAt) {
    inTransaction(db, () => {
      db.prepare('DELETE FROM market_fund_splits WHERE asset_id = ?').run(assetId)
      db.prepare('INSERT INTO market_fund_splits (asset_id, source, fetched_at, reason) VALUES (?, ?, ?, ?)').run(assetId, source, fetchedAt, reason)
      const insert = db.prepare('INSERT INTO market_fund_split_weights (asset_id, dimension, name, weight) VALUES (?, ?, ?, ?)')
      for (const row of sectors) insert.run(assetId, 'sector', row.name, row.weight)
      for (const row of countries) insert.run(assetId, 'country', row.name, row.weight)
    })
  }

  const remove = (assetId) => db.prepare('DELETE FROM market_fund_splits WHERE asset_id = ?').run(assetId)

  // asset id -> { source, fetchedAt, reason, sectors, countries }
  function all() {
    const byAsset = new Map()
    for (const row of db.prepare('SELECT asset_id, source, fetched_at, reason FROM market_fund_splits').all()) {
      byAsset.set(Number(row.asset_id), { source: row.source, fetchedAt: row.fetched_at, reason: row.reason ?? null, sectors: [], countries: [] })
    }
    for (const row of db.prepare('SELECT asset_id, dimension, name, weight FROM market_fund_split_weights ORDER BY weight DESC, name').all()) {
      const split = byAsset.get(Number(row.asset_id))
      split?.[row.dimension === 'sector' ? 'sectors' : 'countries'].push({ name: row.name, weight: Number(row.weight) })
    }
    return byAsset
  }

  return { replace, remove, all }
}
