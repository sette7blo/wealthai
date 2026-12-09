import { inTransaction } from '../transaction.js'

export function createFxRateRepository(db) {
  function upsert(rows) {
    const statement = db.prepare(`
      INSERT INTO fx_rates (currency, date, per_eur) VALUES (?, ?, ?)
      ON CONFLICT (currency, date) DO UPDATE SET per_eur = excluded.per_eur
    `)
    inTransaction(db, () => { for (const row of rows) statement.run(row.currency, row.date, row.perEur) })
  }

  const lastDate = () => db.prepare('SELECT MAX(date) AS date FROM fx_rates').get()?.date ?? null
  const all = () => db.prepare('SELECT currency, date, per_eur FROM fx_rates ORDER BY currency, date').all()
  const currencies = () => db.prepare('SELECT DISTINCT currency FROM fx_rates ORDER BY currency').all().map((row) => row.currency)

  // Changes whenever rows are added or replaced by a restore.
  const fingerprint = () => { const row = db.prepare('SELECT COUNT(*) AS n, MAX(date) AS d, SUM(per_eur) AS s FROM fx_rates').get(); return `${row.n}|${row.d}|${row.s}` }

  return { upsert, lastDate, all, currencies, fingerprint }
}
