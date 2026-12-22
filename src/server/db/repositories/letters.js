// Omaha's yearly letters, one a year (instruction.md 9.19).
const COLUMNS = 'year, content, note, written_on, through, amounts, record'

export function createLetterRepository(db) {
  const list = () => db.prepare(`SELECT ${COLUMNS} FROM yearly_letters ORDER BY year DESC`).all()
  const get = (year) => db.prepare(`SELECT ${COLUMNS} FROM yearly_letters WHERE year = ?`).get(year) ?? null

  // Written again, it takes the place of the one before.
  const save = ({ year, content, note, writtenOn, through, amounts, record }) => db.prepare(`
    INSERT OR REPLACE INTO yearly_letters (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(year, content, note, writtenOn, through, amounts ? 1 : 0, record)

  const remove = (year) => db.prepare('DELETE FROM yearly_letters WHERE year = ?').run(year).changes > 0

  return { list, get, save, remove }
}
