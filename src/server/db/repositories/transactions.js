const COLUMNS = 'id, account_id, asset_id, type, date, quantity, price, amount, fee, currency, note, import_ref, price_confirmed, decision_id, created_at, updated_at'

export function createTransactionRepository(db) {
  // Oldest first, as the ledger replays them; the same day keeps entry order.
  function list({ accountId = null, assetId = null } = {}) {
    const where = []
    const values = []
    if (accountId !== null) { where.push('account_id = ?'); values.push(accountId) }
    if (assetId !== null) { where.push('asset_id = ?'); values.push(assetId) }
    return db.prepare(`SELECT ${COLUMNS} FROM transactions ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY date, id`).all(...values)
  }

  const get = (id) => db.prepare(`SELECT ${COLUMNS} FROM transactions WHERE id = ?`).get(id) ?? null
  const fromDecision = (decisionId) => db.prepare(`SELECT ${COLUMNS} FROM transactions WHERE decision_id = ? ORDER BY date, id`).all(decisionId)
  const hasImportRef = (accountId, ref) => Boolean(db.prepare('SELECT 1 FROM transactions WHERE account_id = ? AND import_ref = ?').get(accountId, ref))

  function insert(t) {
    const result = db.prepare(`
      INSERT INTO transactions (account_id, asset_id, type, date, quantity, price, amount, fee, currency, note, import_ref, decision_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(t.accountId, t.assetId, t.type, t.date, t.quantity, t.price, t.amount, t.fee, t.currency, t.note, t.importRef ?? null, t.decisionId ?? null)
    return get(Number(result.lastInsertRowid))
  }

  function update(id, t) {
    db.prepare(`
      UPDATE transactions SET account_id = ?, asset_id = ?, type = ?, date = ?, quantity = ?, price = ?, amount = ?, fee = ?,
        currency = ?, note = ?, decision_id = ?,
        price_confirmed = CASE WHEN asset_id IS ? AND type = ? AND date = ? AND price = ? THEN price_confirmed ELSE 0 END, updated_at = datetime('now')
      WHERE id = ?
    `).run(t.accountId, t.assetId, t.type, t.date, t.quantity, t.price, t.amount, t.fee, t.currency, t.note, t.decisionId ?? null, t.assetId, t.type, t.date, t.price, id)
    return get(id)
  }

  const confirmPrice = (id) => db.prepare('UPDATE transactions SET price_confirmed = 1 WHERE id = ?').run(id)
  const remove = (id) => db.prepare('DELETE FROM transactions WHERE id = ?').run(id).changes > 0

  // The first trade of each asset, from which its price history is fetched.
  const firstDates = () => db.prepare('SELECT asset_id, MIN(date) AS date FROM transactions WHERE asset_id IS NOT NULL GROUP BY asset_id').all()
  const earliestDate = () => db.prepare('SELECT MIN(date) AS date FROM transactions').get()?.date ?? null
  const countForAsset = (assetId) => Number(db.prepare('SELECT COUNT(*) AS n FROM transactions WHERE asset_id = ?').get(assetId).n)
  const countForAccount = (accountId) => Number(db.prepare('SELECT COUNT(*) AS n FROM transactions WHERE account_id = ?').get(accountId).n)

  return { list, get, fromDecision, hasImportRef, insert, update, confirmPrice, remove, firstDates, earliestDate, countForAsset, countForAccount }
}
