// Migrations of the transactions, kept apart to keep migrations.js short.
// Never edit one that has been released.
export const LEDGER_MIGRATIONS = [
  {
    version: 25,
    name: 'confirmed trade prices',
    // The owner said a trade far from its day's market price is right.
    up: (db) => db.exec('ALTER TABLE transactions ADD COLUMN price_confirmed INTEGER NOT NULL DEFAULT 0')
  }
]
