// Company figures for the owner's view, kept by market data.
import { inTransaction } from '../transaction.js'

// A fiscal year the owner read from the company's report, kept until the
// source has a year ending within a month of it, in the same currency.
export const REPORT_SOURCE = 'report'
const MONTH_MS = 31 * 86_400_000
export const sameYear = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) <= MONTH_MS

export function createFinancialsRepository(db) {
  const reportRows = (assetId) => db.prepare('SELECT period_end, field, value, currency FROM asset_financials WHERE asset_id = ? AND source = ?').all(assetId, REPORT_SOURCE)

  // A fetch replaces everything known about the asset but the report years it
  // does not cover. Current figures may come from another source than the years.
  function replace(assetId, { source, currency, years, current, currentSource }, checkedAt) {
    inTransaction(db, () => {
      const kept = reportRows(assetId).filter((row) => row.currency === currency && !years.some((year) => sameYear(year.periodEnd, row.period_end)))
      db.prepare('DELETE FROM asset_financials WHERE asset_id = ?').run(assetId)
      const insert = db.prepare('INSERT INTO asset_financials (asset_id, period_end, field, value, currency, source) VALUES (?, ?, ?, ?, ?, ?)')
      for (const year of years) for (const [field, value] of Object.entries(year.figures)) insert.run(assetId, year.periodEnd, field, value, currency, source)
      for (const [field, value] of Object.entries(current ?? {})) insert.run(assetId, 'current', field, value, currency, currentSource ?? source)
      for (const row of kept) insert.run(assetId, row.period_end, row.field, row.value, row.currency, REPORT_SOURCE)
      setChecked(assetId, checkedAt)
    })
  }

  // The owner's year replaces a report year of the same fiscal year end.
  function saveReportYear(assetId, periodEnd, currency, figures) {
    inTransaction(db, () => {
      db.prepare('DELETE FROM asset_financials WHERE asset_id = ? AND source = ? AND period_end = ?').run(assetId, REPORT_SOURCE, periodEnd)
      const insert = db.prepare('INSERT INTO asset_financials (asset_id, period_end, field, value, currency, source) VALUES (?, ?, ?, ?, ?, ?)')
      for (const [field, value] of Object.entries(figures)) insert.run(assetId, periodEnd, field, value, currency, REPORT_SOURCE)
    })
  }

  const removeReportYear = (assetId, periodEnd) =>
    db.prepare('DELETE FROM asset_financials WHERE asset_id = ? AND source = ? AND period_end = ?').run(assetId, REPORT_SOURCE, periodEnd).changes > 0

  const checkedAt = (assetId) => db.prepare('SELECT checked_at FROM financial_checks WHERE asset_id = ?').get(assetId)?.checked_at ?? null
  function setChecked(assetId, date) {
    db.prepare(`
      INSERT INTO financial_checks (asset_id, checked_at) VALUES (?, ?)
      ON CONFLICT (asset_id) DO UPDATE SET checked_at = excluded.checked_at
    `).run(assetId, date)
  }

  // Nasdaq's market value and the share count taken from it: { marketValue, shares }.
  const nasdaqCount = (assetId) => Object.fromEntries(db.prepare("SELECT field, value FROM asset_financials WHERE asset_id = ? AND period_end = 'current' AND source = 'nasdaq' AND field IN ('marketValue', 'shares')").all(assetId).map((row) => [row.field, row.value]))

  const all = () => db.prepare('SELECT asset_id, period_end, field, value, currency, source FROM asset_financials ORDER BY asset_id, period_end').all()

  return { replace, saveReportYear, removeReportYear, checkedAt, setChecked, nasdaqCount, all }
}
