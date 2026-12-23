// Migrations of the transactions and of what the owner keeps, apart to keep migrations.js short.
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
  },
  {
    version: 27,
    name: 'values over time',
    // The owner's values per share, set, confirmed or removed, starting with
    // the ones there are, at the last close of their day. instruction.md 5.
    up: (db) => db.exec(`
      CREATE TABLE value_estimates (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        asset_id INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
        date TEXT NOT NULL,
        action TEXT NOT NULL CHECK (action IN ('set', 'confirmed', 'removed')),
        value REAL,
        price REAL,
        currency TEXT NOT NULL,
        UNIQUE (asset_id, date)
      );
      ALTER TABLE assets ADD COLUMN value_confirmed_date TEXT;
      INSERT INTO value_estimates (asset_id, date, action, value, price, currency)
        SELECT id, value_estimate_date, 'set', value_estimate,
          (SELECT close FROM prices WHERE asset_id = assets.id AND date <= assets.value_estimate_date ORDER BY date DESC LIMIT 1), currency
        FROM assets WHERE value_estimate IS NOT NULL AND value_estimate_date IS NOT NULL;
    `)
  },
  {
    version: 28,
    name: 'kept company reports',
    // The text of the reports the owner keeps for Omaha. instruction.md 9.18.
    up: (db) => db.exec(`
      CREATE TABLE company_reports (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        asset_id INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
        period_end TEXT NOT NULL,
        title TEXT NOT NULL,
        pages INTEGER NOT NULL,
        characters INTEGER NOT NULL,
        added TEXT NOT NULL
      );
      CREATE INDEX company_reports_asset ON company_reports (asset_id, period_end);
      CREATE TABLE company_report_pages (
        report_id INTEGER NOT NULL REFERENCES company_reports(id) ON DELETE CASCADE,
        page INTEGER NOT NULL,
        text TEXT NOT NULL,
        PRIMARY KEY (report_id, page)
      );
    `)
  },
  {
    version: 29,
    name: 'yearly letters',
    // Omaha's letter on each year, with Wealthai's own figures for it as they
    // were that day. instruction.md 9.19.
    up: (db) => db.exec(`
      CREATE TABLE yearly_letters (
        year INTEGER PRIMARY KEY,
        content TEXT NOT NULL,
        note TEXT,
        written_on TEXT NOT NULL,
        through TEXT NOT NULL,
        amounts INTEGER NOT NULL DEFAULT 0,
        record TEXT NOT NULL
      );
    `)
  },
  {
    version: 30,
    name: 'ai usage',
    // What each request to the AI provider used and cost, and the sum beside
    // each answer. instruction.md 9.20.
    up: (db) => db.exec(`
      CREATE TABLE ai_usage (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        date TEXT NOT NULL,
        purpose TEXT NOT NULL,
        model TEXT,
        input INTEGER,
        cached INTEGER,
        output INTEGER,
        cost_usd REAL
      );
      CREATE INDEX ai_usage_date ON ai_usage (date);
      ALTER TABLE adviser_messages ADD COLUMN usage TEXT;
    `)
  },
  {
    version: 31,
    name: 'moments',
    // The owner's limits on an asset, and what they dismissed on the
    // Overview. instruction.md 9.21.
    up: (db) => db.exec(`
      CREATE TABLE asset_limits (
        asset_id INTEGER PRIMARY KEY REFERENCES assets(id) ON DELETE CASCADE,
        price_below REAL,
        price_above REAL,
        share_above REAL
      );
      CREATE TABLE dismissed_moments (
        key TEXT PRIMARY KEY,
        asset_id INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
        crossing INTEGER NOT NULL DEFAULT 0,
        dismissed_on TEXT NOT NULL
      );
      CREATE INDEX dismissed_moments_asset ON dismissed_moments (asset_id);
    `)
  }
]
