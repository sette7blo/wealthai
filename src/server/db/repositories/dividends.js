// Dividend events and earnings dates of assets, kept by market data.
import { inTransaction } from '../transaction.js'

export function createDividendRepository(db) {
  // Yahoo's history gives the amount; an exchange's data gives the amount and
  // the pay date and wins over Yahoo's. A known pay date is never dropped.
  function upsert(assetId, rows, source) {
    const statement = db.prepare(`
      INSERT INTO dividend_events (asset_id, ex_date, amount, currency, pay_date, source) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (asset_id, ex_date) DO UPDATE SET
        amount = CASE WHEN excluded.source != 'yahoo' OR dividend_events.source = 'yahoo' THEN excluded.amount ELSE dividend_events.amount END,
        currency = CASE WHEN excluded.source != 'yahoo' OR dividend_events.source = 'yahoo' THEN excluded.currency ELSE dividend_events.currency END,
        source = CASE WHEN excluded.source != 'yahoo' THEN excluded.source ELSE dividend_events.source END,
        pay_date = COALESCE(excluded.pay_date, dividend_events.pay_date)
    `)
    inTransaction(db, () => { for (const row of rows) statement.run(assetId, row.exDate, row.amount, row.currency, row.payDate ?? null, source) })
  }

  // Upcoming earnings dates are replaced on each lookup; past ones stay.
  function setEarnings(assetId, dates, source, today) {
    db.prepare('DELETE FROM earnings_dates WHERE asset_id = ? AND date >= ?').run(assetId, today)
    const statement = db.prepare('INSERT OR IGNORE INTO earnings_dates (asset_id, date, source) VALUES (?, ?, ?)')
    for (const date of dates) statement.run(assetId, date, source)
  }

  const checkedAt = (assetId) => db.prepare('SELECT checked_at FROM event_checks WHERE asset_id = ?').get(assetId)?.checked_at ?? null
  const setChecked = (assetId, date) => db.prepare(`
    INSERT INTO event_checks (asset_id, checked_at) VALUES (?, ?)
    ON CONFLICT (asset_id) DO UPDATE SET checked_at = excluded.checked_at
  `).run(assetId, date)

  const requestedFrom = (assetId) => db.prepare('SELECT requested_from FROM dividend_history_starts WHERE asset_id = ?').get(assetId)?.requested_from ?? null
  const setRequestedFrom = (assetId, date) => db.prepare(`
    INSERT INTO dividend_history_starts (asset_id, requested_from) VALUES (?, ?)
    ON CONFLICT (asset_id) DO UPDATE SET requested_from = excluded.requested_from
  `).run(assetId, date)

  const allDividends = () => db.prepare('SELECT asset_id, ex_date, amount, currency, pay_date, source FROM dividend_events ORDER BY asset_id, ex_date').all()
  const allEarnings = () => db.prepare('SELECT asset_id, date, source FROM earnings_dates ORDER BY asset_id, date').all()

  return { upsert, setEarnings, checkedAt, setChecked, requestedFrom, setRequestedFrom, allDividends, allEarnings }
}
