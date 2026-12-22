// The owner's values per share over time (instruction.md 5): each set, kept
// ('confirmed') or removed, one row a day, with the price that day.
const COLUMNS = 'id, asset_id, date, action, value, price, currency'

export function createValueEstimateRepository(db) {
  const list = (assetId) => db.prepare(`SELECT ${COLUMNS} FROM value_estimates WHERE asset_id = ? ORDER BY date DESC, id DESC`).all(assetId)

  // The last word of a day stands.
  const save = (assetId, { date, action, value, price, currency }) => db.prepare(`
    INSERT INTO value_estimates (asset_id, date, action, value, price, currency) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT (asset_id, date) DO UPDATE SET action = excluded.action, value = excluded.value, price = excluded.price, currency = excluded.currency
  `).run(assetId, date, action, value, price, currency)

  return { list, save }
}
