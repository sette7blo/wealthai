import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'

import { MIGRATIONS, runMigrations } from '../src/server/db/migrations.js'

const quiet = (run) => {
  const log = console.log
  console.log = () => {}
  try { return run() } finally { console.log = log }
}

test('migration versions are unique and ascending', () => {
  const versions = MIGRATIONS.map((migration) => migration.version)
  assert.deepEqual(versions, [...versions].sort((a, b) => a - b))
  assert.equal(new Set(versions).size, versions.length)
})

test('migrations run once and record their version', () => {
  const db = new DatabaseSync(':memory:')
  quiet(() => runMigrations(db))
  quiet(() => runMigrations(db))
  const rows = db.prepare('SELECT version FROM schema_migrations ORDER BY version').all()
  assert.deepEqual(rows.map((row) => row.version), MIGRATIONS.map((migration) => migration.version))
})

test('a failing migration rolls back and leaves no record', () => {
  const db = new DatabaseSync(':memory:')
  const broken = [{ version: 1, name: 'broken', up(conn) { conn.exec('CREATE TABLE half (id INTEGER)'); throw new Error('boom') } }]
  assert.throws(() => quiet(() => runMigrations(db, broken)), /boom/)
  assert.equal(db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name = 'half'").get().n, 0)
  assert.equal(db.prepare('SELECT count(*) AS n FROM schema_migrations').get().n, 0)
})

test('a database from a newer version is refused', () => {
  const db = new DatabaseSync(':memory:')
  quiet(() => runMigrations(db))
  db.prepare('INSERT INTO schema_migrations (version, name) VALUES (?, ?)').run(9999, 'future')
  assert.throws(() => runMigrations(db), /migration 9999/)
})


test('a US-style stock with no country is looked up again, with its figures', () => {
  const db = new DatabaseSync(':memory:')
  db.exec('PRAGMA foreign_keys = ON')
  const before = MIGRATIONS.filter((migration) => migration.version < 19)
  quiet(() => runMigrations(db, before))
  const add = db.prepare("INSERT INTO assets (symbol, name, kind, currency, provider, provider_id, country, profile_checked_at) VALUES (?, ?, 'stock', ?, 'yahoo', ?, ?, '2026-12-15')")
  const id = (symbol, currency, country) => Number(add.run(symbol, symbol, currency, symbol, country).lastInsertRowid)
  const enlay = id('ENLAY', 'USD', null)
  const lnvgy = id('LNVGY', 'USD', 'China')
  const trz = id('TRZ.TO', 'CAD', null)
  for (const asset of [enlay, lnvgy, trz]) db.prepare("INSERT INTO financial_checks (asset_id, checked_at) VALUES (?, '2026-12-15')").run(asset)
  quiet(() => runMigrations(db, MIGRATIONS.filter((migration) => migration.version <= 19)))
  const checked = (asset) => db.prepare('SELECT profile_checked_at AS at FROM assets WHERE id = ?').get(asset).at
  const figures = (asset) => db.prepare('SELECT count(*) AS n FROM financial_checks WHERE asset_id = ?').get(asset).n
  assert.equal(checked(enlay), null)
  assert.equal(figures(enlay), 0)
  assert.equal(checked(lnvgy), '2026-12-15')
  assert.equal(figures(lnvgy), 1)
  assert.equal(checked(trz), '2026-12-15')
  assert.equal(figures(trz), 1)
})
