const COLUMNS = 'id, name, kind, currency, cost_method, track_cash, notes, archived, created_at, updated_at'

export function createAccountRepository(db) {
  const list = () => db.prepare(`SELECT ${COLUMNS} FROM accounts ORDER BY archived, name COLLATE NOCASE`).all()
  const get = (id) => db.prepare(`SELECT ${COLUMNS} FROM accounts WHERE id = ?`).get(id) ?? null
  const findByName = (name) => db.prepare(`SELECT ${COLUMNS} FROM accounts WHERE name = ? COLLATE NOCASE`).get(name) ?? null

  function insert({ name, kind, currency, costMethod, trackCash, notes }) {
    const result = db.prepare('INSERT INTO accounts (name, kind, currency, cost_method, track_cash, notes) VALUES (?, ?, ?, ?, ?, ?)')
      .run(name, kind, currency, costMethod, trackCash ? 1 : 0, notes)
    return get(Number(result.lastInsertRowid))
  }

  function update(id, { name, kind, currency, costMethod, trackCash, notes, archived }) {
    db.prepare(`
      UPDATE accounts SET name = ?, kind = ?, currency = ?, cost_method = ?, track_cash = ?, notes = ?, archived = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(name, kind, currency, costMethod, trackCash ? 1 : 0, notes, archived ? 1 : 0, id)
    return get(id)
  }

  const remove = (id) => db.prepare('DELETE FROM accounts WHERE id = ?').run(id).changes > 0

  return { list, get, findByName, insert, update, remove }
}
