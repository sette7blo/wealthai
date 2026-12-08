const COLUMNS = 'id, symbol, name, kind, currency, provider, provider_id, isin, country, sector, created_at, updated_at'

export function createAssetRepository(db) {
  const list = () => db.prepare(`SELECT ${COLUMNS} FROM assets ORDER BY symbol COLLATE NOCASE`).all()
  const get = (id) => db.prepare(`SELECT ${COLUMNS} FROM assets WHERE id = ?`).get(id) ?? null
  const findBySource = (provider, providerId) => db.prepare(`SELECT ${COLUMNS} FROM assets WHERE provider = ? AND provider_id = ?`).get(provider, providerId) ?? null
  const findBySymbol = (symbol) => db.prepare(`SELECT ${COLUMNS} FROM assets WHERE symbol = ? COLLATE NOCASE OR provider_id = ? COLLATE NOCASE OR isin = ? COLLATE NOCASE ORDER BY id`).all(symbol, symbol, symbol)

  function insert(asset) {
    const result = db.prepare(`
      INSERT INTO assets (symbol, name, kind, currency, provider, provider_id, isin, country, sector)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(asset.symbol, asset.name, asset.kind, asset.currency, asset.provider, asset.providerId, asset.isin, asset.country, asset.sector)
    return get(Number(result.lastInsertRowid))
  }

  function update(id, asset) {
    db.prepare(`
      UPDATE assets SET symbol = ?, name = ?, kind = ?, isin = ?, country = ?, sector = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(asset.symbol, asset.name, asset.kind, asset.isin, asset.country, asset.sector, id)
    return get(id)
  }

  // Stocks never looked up for their country and sector.
  const unprofiled = () => db.prepare(`SELECT ${COLUMNS} FROM assets WHERE provider = 'yahoo' AND kind = 'stock' AND profile_checked_at IS NULL ORDER BY id`).all()

  // Fills only what is empty: a value typed by hand stays.
  function fillProfile(id, { country, sector }) {
    db.prepare(`
      UPDATE assets SET country = COALESCE(country, ?), sector = COALESCE(sector, ?), profile_checked_at = datetime('now')
      WHERE id = ?
    `).run(country ?? null, sector ?? null, id)
  }

  const remove = (id) => db.prepare('DELETE FROM assets WHERE id = ?').run(id).changes > 0

  return { list, get, findBySource, findBySymbol, insert, update, unprofiled, fillProfile, remove }
}
