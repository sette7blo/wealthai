// Company figures for the owner's view, kept by market data.
import { inTransaction } from '../transaction.js'

export function createFinancialsRepository(db) {
  // A fetch replaces everything known about the asset.
  // Current figures may come from another source than the years.
  function replace(assetId, { source, currency, years, current, currentSource }, checkedAt) {
    inTransaction(db, () => {
      db.prepare('DELETE FROM asset_financials WHERE asset_id = ?').run(assetId)
      const insert = db.prepare('INSERT INTO asset_financials (asset_id, period_end, field, value, currency, source) VALUES (?, ?, ?, ?, ?, ?)')
      for (const year of years) for (const [field, value] of Object.entries(year.figures)) insert.run(assetId, year.periodEnd, field, value, currency, source)
      for (const [field, value] of Object.entries(current ?? {})) insert.run(assetId, 'current', field, value, currency, currentSource ?? source)
      setChecked(assetId, checkedAt)
    })
  }

  const checkedAt = (assetId) => db.prepare('SELECT checked_at FROM financial_checks WHERE asset_id = ?').get(assetId)?.checked_at ?? null
  function setChecked(assetId, date) {
    db.prepare(`
      INSERT INTO financial_checks (asset_id, checked_at) VALUES (?, ?)
      ON CONFLICT (asset_id) DO UPDATE SET checked_at = excluded.checked_at
    `).run(assetId, date)
  }

  const all = () => db.prepare('SELECT asset_id, period_end, field, value, currency, source FROM asset_financials ORDER BY asset_id, period_end').all()

  return { replace, checkedAt, setChecked, all }
}
