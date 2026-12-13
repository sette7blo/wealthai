import { inTransaction } from '../transaction.js'

export function createPriceRepository(db) {
  // A manual close is never overwritten by a fetched one.
  function upsert(assetId, rows, source) {
    const statement = db.prepare(`
      INSERT INTO prices (asset_id, date, close, source) VALUES (?, ?, ?, ?)
      ON CONFLICT (asset_id, date) DO UPDATE SET close = excluded.close, source = excluded.source
      WHERE prices.source != 'manual' OR excluded.source = 'manual'
    `)
    // One commit for the lot: years of closes one commit each stall the server.
    inTransaction(db, () => { for (const row of rows) statement.run(assetId, row.date, row.close, source) })
  }

  const firstDate = (assetId) => db.prepare('SELECT MIN(date) AS date FROM prices WHERE asset_id = ?').get(assetId)?.date ?? null
  const lastDate = (assetId) => db.prepare('SELECT MAX(date) AS date FROM prices WHERE asset_id = ?').get(assetId)?.date ?? null
  // The newest two closes: the price now and the one before, for the day change.
  const latestTwo = () => db.prepare(`
    SELECT asset_id, date, close FROM (
      SELECT asset_id, date, close, ROW_NUMBER() OVER (PARTITION BY asset_id ORDER BY date DESC) AS n FROM prices
    ) WHERE n <= 2 ORDER BY asset_id, date DESC
  `).all()
  const history = (assetId, from = '0000-00-00') => db.prepare('SELECT date, close, source FROM prices WHERE asset_id = ? AND date >= ? ORDER BY date').all(assetId, from)
  // Every close up to a day, for replaying values over time.
  const allUntil = (to) => db.prepare('SELECT asset_id, date, close FROM prices WHERE date <= ? ORDER BY asset_id, date').all(to)
  const requestedFrom = (assetId) => db.prepare('SELECT requested_from FROM price_history_starts WHERE asset_id = ?').get(assetId)?.requested_from ?? null
  const setRequestedFrom = (assetId, date) => db.prepare(`
    INSERT INTO price_history_starts (asset_id, requested_from) VALUES (?, ?)
    ON CONFLICT (asset_id) DO UPDATE SET requested_from = excluded.requested_from
  `).run(assetId, date)
  // Every price of an asset, and where its history was asked from.
  function removeAll(assetId) {
    inTransaction(db, () => {
      db.prepare('DELETE FROM prices WHERE asset_id = ?').run(assetId)
      db.prepare('DELETE FROM price_history_starts WHERE asset_id = ?').run(assetId)
    })
  }
  // Only a close set by hand: a fetched one comes back with the next refresh.
  const removeManual = (assetId, date) => db.prepare("DELETE FROM prices WHERE asset_id = ? AND date = ? AND source = 'manual'").run(assetId, date).changes > 0

  return { upsert, firstDate, lastDate, latestTwo, history, allUntil, requestedFrom, setRequestedFrom, removeManual, removeAll }
}
