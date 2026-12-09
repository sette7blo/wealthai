import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'

import { MIGRATIONS, runMigrations } from '../src/server/db/migrations.js'
import { gicsSector, normaliseSector, SECTORS } from '../src/server/shared/sectors.js'

test('there are 11 GICS sectors and each maps to itself', () => {
  assert.equal(SECTORS.length, 11)
  for (const sector of SECTORS) assert.equal(gicsSector(sector), sector)
})

test('source names map to GICS sectors', () => {
  const cases = {
    Finance: 'Financials',
    'Financial Services': 'Financials',
    Technology: 'Information Technology',
    Telecommunications: 'Communication Services',
    'Basic Materials': 'Materials',
    'Consumer Cyclical': 'Consumer Discretionary',
    'Consumer Defensive': 'Consumer Staples',
    Healthcare: 'Health Care',
    'Capital Goods': 'Industrials',
    'Public Utilities': 'Utilities',
    '  health   care ': 'Health Care',
    'Health & Care': null
  }
  for (const [name, sector] of Object.entries(cases)) assert.equal(gicsSector(name), sector, name)
})

test('unknown names are kept as given; empty becomes null', () => {
  assert.equal(normaliseSector('Miscellaneous'), 'Miscellaneous')
  assert.equal(normaliseSector(' Shipping '), 'Shipping')
  assert.equal(normaliseSector(''), null)
  assert.equal(normaliseSector(null), null)
  assert.equal(normaliseSector('finance'), 'Financials')
})

test('migration 7 converts stored sectors and keeps unknown ones', () => {
  const db = new DatabaseSync(':memory:')
  const log = console.log
  console.log = () => {}
  try {
    runMigrations(db, MIGRATIONS.filter((migration) => migration.version < 7))
    const add = db.prepare("INSERT INTO assets (symbol, name, kind, currency, provider, provider_id, sector) VALUES (?, ?, 'stock', 'USD', 'manual', ?, ?)")
    add.run('A', 'A', 'A', 'Finance')
    add.run('B', 'B', 'B', 'Technology')
    add.run('C', 'C', 'C', 'Shipping')
    add.run('D', 'D', 'D', null)
    runMigrations(db)
  } finally {
    console.log = log
  }
  const sectors = db.prepare('SELECT symbol, sector FROM assets ORDER BY symbol').all().map((row) => [row.symbol, row.sector])
  assert.deepEqual(sectors, [['A', 'Financials'], ['B', 'Information Technology'], ['C', 'Shipping'], ['D', null]])
})
