// What Omaha found on the web about a company (instruction.md 9.12).
const COLUMNS = 'id, asset_id, fact, url, title, published, checked, query, conversation_id'
// Kept per company; the oldest checked go first.
const PER_ASSET = 30

export function createFindingsRepository(db) {
  const list = (assetId) => db.prepare(`SELECT ${COLUMNS} FROM adviser_findings WHERE asset_id = ? ORDER BY checked DESC, COALESCE(published, '') DESC, id DESC`).all(assetId)

  // A finding from the same source replaces the older one for that company.
  function add(assetId, findings, { checked, query = null, conversationId = null }) {
    db.exec('BEGIN IMMEDIATE')
    try {
      for (const finding of findings) {
        db.prepare('DELETE FROM adviser_findings WHERE asset_id = ? AND url = ?').run(assetId, finding.url)
        db.prepare('INSERT INTO adviser_findings (asset_id, fact, url, title, published, checked, query, conversation_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
          .run(assetId, finding.fact, finding.url, finding.title ?? null, finding.published ?? null, checked, query, conversationId)
      }
      db.prepare(`DELETE FROM adviser_findings WHERE asset_id = ? AND id NOT IN (SELECT id FROM adviser_findings WHERE asset_id = ? ORDER BY checked DESC, id DESC LIMIT ${PER_ASSET})`).run(assetId, assetId)
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
    return list(assetId)
  }

  const remove = (id) => db.prepare('DELETE FROM adviser_findings WHERE id = ?').run(id).changes > 0

  return { list, add, remove }
}
