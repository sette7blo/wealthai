const COLUMNS = `id, symbol, name, kind, currency, provider, provider_id, isin, country, sector, website, value_estimate, value_estimate_date, value_confirmed_date, thesis, watched_since, mer, created_at, updated_at,
  (SELECT fetched_at FROM asset_logos WHERE asset_id = assets.id AND data IS NOT NULL) AS logo_at`

export function createAssetRepository(db) {
  const list = () => db.prepare(`SELECT ${COLUMNS} FROM assets ORDER BY symbol COLLATE NOCASE`).all()
  const get = (id) => db.prepare(`SELECT ${COLUMNS} FROM assets WHERE id = ?`).get(id) ?? null
  const findBySource = (provider, providerId) => db.prepare(`SELECT ${COLUMNS} FROM assets WHERE provider = ? AND provider_id = ?`).get(provider, providerId) ?? null
  const findBySymbol = (symbol) => db.prepare(`SELECT ${COLUMNS} FROM assets WHERE symbol = ? COLLATE NOCASE OR provider_id = ? COLLATE NOCASE OR isin = ? COLLATE NOCASE ORDER BY id`).all(symbol, symbol, symbol)

  function insert(asset) {
    const result = db.prepare(`
      INSERT INTO assets (symbol, name, kind, currency, provider, provider_id, isin, country, sector, website)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(asset.symbol, asset.name, asset.kind, asset.currency, asset.provider, asset.providerId, asset.isin, asset.country, asset.sector, asset.website)
    return get(Number(result.lastInsertRowid))
  }

  function update(id, asset) {
    db.prepare(`
      UPDATE assets SET symbol = ?, name = ?, kind = ?, currency = ?, isin = ?, country = ?, sector = ?, website = ?,
        value_estimate = ?, value_estimate_date = ?, value_confirmed_date = ?, thesis = ?, watched_since = ?, mer = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(asset.symbol, asset.name, asset.kind, asset.currency, asset.isin, asset.country, asset.sector, asset.website, asset.valueEstimate ?? null, asset.valueEstimateDate ?? null, asset.valueConfirmedDate ?? null, asset.thesis ?? null, asset.watchedSince ?? null, asset.mer ?? null, id)
    return get(id)
  }

  const confirmValue = (id, date) => db.prepare("UPDATE assets SET value_confirmed_date = ?, updated_at = datetime('now') WHERE id = ?").run(date, id)

  // Stocks never looked up for their country and sector, and ETFs for their
  // issuer's site.
  const unprofiled = () => db.prepare(`SELECT ${COLUMNS} FROM assets WHERE provider = 'yahoo' AND kind IN ('stock', 'etf') AND profile_checked_at IS NULL ORDER BY id`).all()

  // Fills only what is empty: a value typed by hand stays.
  function fillProfile(id, { country, sector, website }) {
    db.prepare(`
      UPDATE assets SET country = COALESCE(country, ?), sector = COALESCE(sector, ?), website = COALESCE(website, ?), profile_checked_at = datetime('now')
      WHERE id = ?
    `).run(country ?? null, sector ?? null, website ?? null, id)
  }

  // Assets with somewhere to get a logo from that were never looked at.
  const unlogoed = () => db.prepare(`
    SELECT ${COLUMNS} FROM assets
    WHERE (website IS NOT NULL OR provider = 'coingecko') AND NOT EXISTS (SELECT 1 FROM asset_logos WHERE asset_id = assets.id)
    ORDER BY id
  `).all()
  const saveLogo = (id, logo) => db.prepare(`
    INSERT INTO asset_logos (asset_id, mime, data, fetched_at) VALUES (?, ?, ?, datetime('now'))
    ON CONFLICT (asset_id) DO UPDATE SET mime = excluded.mime, data = excluded.data, fetched_at = excluded.fetched_at
  `).run(id, logo?.mime ?? null, logo?.data ?? null)
  const logo = (id) => db.prepare('SELECT mime, data FROM asset_logos WHERE asset_id = ? AND data IS NOT NULL').get(id) ?? null
  const forgetLogo = (id) => db.prepare('DELETE FROM asset_logos WHERE asset_id = ?').run(id)

  const remove = (id) => db.prepare('DELETE FROM assets WHERE id = ?').run(id).changes > 0

  return { list, get, findBySource, findBySymbol, insert, update, confirmValue, unprofiled, fillProfile, unlogoed, saveLogo, logo, forgetLogo, remove }
}
