// Migrations of the transactions, kept apart to keep migrations.js short.
// Never edit one that has been released.
export const LEDGER_MIGRATIONS = [
  {
    version: 25,
    name: 'confirmed trade prices',
    // The owner said a trade far from its day's market price is right.
    up: (db) => db.exec('ALTER TABLE transactions ADD COLUMN price_confirmed INTEGER NOT NULL DEFAULT 0')
  },
  {
    version: 26,
    name: 'purchase decisions',
    // What the owner decided about a purchase and what was known that day.
    // A buy may name the decision it came from. instruction.md 9.16.
    up: (db) => db.exec(`
      CREATE TABLE decisions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        asset_id INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
        date TEXT NOT NULL,
        choice TEXT NOT NULL CHECK (choice IN ('buy', 'pass')),
        reason TEXT NOT NULL,
        quantity REAL,
        price REAL,
        price_date TEXT,
        currency TEXT NOT NULL,
        value_estimate REAL,
        margin_wanted REAL,
        checklist TEXT,
        weight REAL,
        weight_after REAL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX decisions_asset ON decisions (asset_id, date);
      ALTER TABLE transactions ADD COLUMN decision_id INTEGER REFERENCES decisions(id) ON DELETE SET NULL;
      CREATE INDEX transactions_decision ON transactions (decision_id);
    `)
  }
]
