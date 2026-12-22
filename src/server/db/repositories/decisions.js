// The owner's decisions about purchases (instruction.md 9.16).
const COLUMNS = 'id, asset_id, date, choice, reason, quantity, price, price_date, currency, value_estimate, margin_wanted, checklist, weight, weight_after'

export function createDecisionRepository(db) {
  const list = (assetId = null) => assetId === null
    ? db.prepare(`SELECT ${COLUMNS} FROM decisions ORDER BY date DESC, id DESC`).all()
    : db.prepare(`SELECT ${COLUMNS} FROM decisions WHERE asset_id = ? ORDER BY date DESC, id DESC`).all(assetId)
  const get = (id) => db.prepare(`SELECT ${COLUMNS} FROM decisions WHERE id = ?`).get(id) ?? null

  function insert(d) {
    const result = db.prepare(`
      INSERT INTO decisions (asset_id, date, choice, reason, quantity, price, price_date, currency, value_estimate, margin_wanted, checklist, weight, weight_after)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(d.assetId, d.date, d.choice, d.reason, d.quantity, d.price, d.priceDate, d.currency, d.valueEstimate, d.marginWanted, d.checklist, d.weight, d.weightAfter)
    return get(Number(result.lastInsertRowid))
  }

  const remove = (id) => db.prepare('DELETE FROM decisions WHERE id = ?').run(id).changes > 0

  return { list, get, insert, remove }
}
