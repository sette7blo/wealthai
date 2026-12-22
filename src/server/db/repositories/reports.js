// The text of company reports the owner kept, page by page (instruction.md 9.18).
import { inTransaction } from '../transaction.js'

const COLUMNS = 'id, asset_id, period_end, title, pages, characters, added'

export function createReportRepository(db) {
  const list = (assetId) => db.prepare(`SELECT ${COLUMNS} FROM company_reports WHERE asset_id = ? ORDER BY period_end DESC, title`).all(assetId)
  const pages = (id) => db.prepare('SELECT page, text FROM company_report_pages WHERE report_id = ? ORDER BY page').all(id)

  // The same title for the same year takes the older one's place.
  function save(assetId, { periodEnd, title, added, pages: texts }) {
    return inTransaction(db, () => {
      db.prepare('DELETE FROM company_reports WHERE asset_id = ? AND period_end = ? AND title = ? COLLATE NOCASE').run(assetId, periodEnd, title)
      const id = Number(db.prepare('INSERT INTO company_reports (asset_id, period_end, title, pages, characters, added) VALUES (?, ?, ?, ?, ?, ?)')
        .run(assetId, periodEnd, title, texts.length, texts.reduce((sum, text) => sum + text.length, 0), added).lastInsertRowid)
      const insert = db.prepare('INSERT INTO company_report_pages (report_id, page, text) VALUES (?, ?, ?)')
      texts.forEach((text, index) => { if (text) insert.run(id, index + 1, text) })
      return db.prepare(`SELECT ${COLUMNS} FROM company_reports WHERE id = ?`).get(id)
    })
  }

  const remove = (assetId, id) => db.prepare('DELETE FROM company_reports WHERE id = ? AND asset_id = ?').run(id, assetId).changes > 0

  return { list, pages, save, remove }
}
