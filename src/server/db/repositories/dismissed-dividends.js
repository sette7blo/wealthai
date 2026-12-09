// Suggested dividends the owner dismissed.
export function createDismissedDividendRepository(db) {
  const add = (accountId, assetId, exDate) => db.prepare('INSERT OR IGNORE INTO dismissed_dividends (account_id, asset_id, ex_date) VALUES (?, ?, ?)').run(accountId, assetId, exDate)
  const all = () => db.prepare('SELECT account_id, asset_id, ex_date FROM dismissed_dividends').all()
  return { add, all }
}
