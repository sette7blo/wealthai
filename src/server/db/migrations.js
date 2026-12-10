// Ordered, append-only list. Never edit a released migration: add a new one.
// Each runs once inside a transaction and is recorded in schema_migrations.
import { normaliseSector } from '../shared/sectors.js'
export const MIGRATIONS = [
  {
    version: 1,
    name: 'foundation',
    up(db) {
      db.exec(`
        CREATE TABLE settings (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL,
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE api_keys (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          prefix TEXT NOT NULL,
          key_hash TEXT NOT NULL UNIQUE,
          scope TEXT NOT NULL DEFAULT 'admin',
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          last_used_at TEXT,
          CHECK (scope IN ('admin', 'read'))
        );
      `)
    }
  },
  {
    version: 2,
    name: 'portfolio',
    up(db) {
      db.exec(`
        CREATE TABLE accounts (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL UNIQUE COLLATE NOCASE,
          kind TEXT NOT NULL DEFAULT 'broker',
          currency TEXT NOT NULL,
          cost_method TEXT NOT NULL DEFAULT 'average',
          notes TEXT,
          archived INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now')),
          CHECK (kind IN ('broker', 'exchange', 'wallet', 'bank', 'pension', 'other')),
          CHECK (cost_method IN ('average', 'fifo')),
          CHECK (archived IN (0, 1))
        );

        -- An instrument and where its price comes from. provider_id is the
        -- Yahoo symbol, the CoinGecko coin id, or the symbol for manual prices.
        CREATE TABLE assets (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          symbol TEXT NOT NULL,
          name TEXT NOT NULL,
          kind TEXT NOT NULL,
          currency TEXT NOT NULL,
          provider TEXT NOT NULL,
          provider_id TEXT NOT NULL,
          isin TEXT,
          country TEXT,
          sector TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now')),
          UNIQUE (provider, provider_id),
          CHECK (kind IN ('stock', 'etf', 'crypto', 'fund', 'bond', 'commodity', 'other')),
          CHECK (provider IN ('yahoo', 'coingecko', 'manual'))
        );

        CREATE INDEX assets_symbol ON assets (symbol COLLATE NOCASE);

        -- Amounts are in the transaction currency, which for trades is the
        -- asset currency. quantity is units for trades and the ratio for a split.
        CREATE TABLE transactions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          account_id INTEGER NOT NULL REFERENCES accounts (id) ON DELETE RESTRICT,
          asset_id INTEGER REFERENCES assets (id) ON DELETE RESTRICT,
          type TEXT NOT NULL,
          date TEXT NOT NULL,
          quantity REAL NOT NULL DEFAULT 0,
          price REAL NOT NULL DEFAULT 0,
          amount REAL NOT NULL DEFAULT 0,
          fee REAL NOT NULL DEFAULT 0,
          currency TEXT NOT NULL,
          note TEXT,
          import_ref TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now')),
          CHECK (type IN ('buy', 'sell', 'dividend', 'interest', 'fee', 'deposit', 'withdrawal', 'transfer_in', 'transfer_out', 'split', 'reward')),
          CHECK (quantity >= 0 AND price >= 0 AND amount >= 0 AND fee >= 0),
          UNIQUE (account_id, import_ref)
        );

        CREATE INDEX transactions_account_date ON transactions (account_id, date);
        CREATE INDEX transactions_asset_date ON transactions (asset_id, date);

        -- Daily closes in the asset currency.
        CREATE TABLE prices (
          asset_id INTEGER NOT NULL REFERENCES assets (id) ON DELETE CASCADE,
          date TEXT NOT NULL,
          close REAL NOT NULL,
          source TEXT NOT NULL,
          PRIMARY KEY (asset_id, date),
          CHECK (close >= 0)
        );

        -- ECB reference rates: one euro is per_eur units of the currency.
        CREATE TABLE fx_rates (
          currency TEXT NOT NULL,
          date TEXT NOT NULL,
          per_eur REAL NOT NULL,
          PRIMARY KEY (currency, date),
          CHECK (per_eur > 0)
        );
      `)
    }
  },
  {
    version: 3,
    name: 'asset profiles',
    up(db) {
      // When a stock's country and sector were last looked up; null = never.
      db.exec('ALTER TABLE assets ADD COLUMN profile_checked_at TEXT')
    }
  },
  {
    version: 4,
    name: 'asset logos',
    up(db) {
      db.exec(`
        ALTER TABLE assets ADD COLUMN website TEXT;

        -- One image per asset, fetched once. data NULL: looked for, none found.
        CREATE TABLE asset_logos (
          asset_id INTEGER PRIMARY KEY REFERENCES assets(id) ON DELETE CASCADE,
          mime TEXT,
          data BLOB,
          fetched_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        -- Stocks looked up before websites were kept are looked up again;
        -- only empty fields are filled, so nothing typed by hand changes.
        UPDATE assets SET profile_checked_at = NULL;
      `)
    }
  },
  {
    version: 5,
    name: 'account cash',
    up(db) {
      // 1: the account's cash is replayed from its transactions and held.
      db.exec('ALTER TABLE accounts ADD COLUMN track_cash INTEGER NOT NULL DEFAULT 0')
    }
  },
  {
    version: 6,
    name: 'price history starts',
    up(db) {
      // The day each asset's history was last asked to start from, so a
      // source with less history is not asked again on every refresh.
      db.exec(`
        CREATE TABLE price_history_starts (
          asset_id INTEGER PRIMARY KEY REFERENCES assets(id) ON DELETE CASCADE,
          requested_from TEXT NOT NULL
        )
      `)
    }
  },
  {
    version: 7,
    name: 'gics sectors',
    up(db) {
      // Sectors from every source, and known names typed by hand, become the
      // 11 GICS names; anything else is kept as typed.
      const rows = db.prepare('SELECT id, sector FROM assets WHERE sector IS NOT NULL').all()
      const update = db.prepare('UPDATE assets SET sector = ? WHERE id = ?')
      for (const row of rows) {
        const sector = normaliseSector(row.sector)
        if (sector !== row.sector) update.run(sector, row.id)
      }
    }
  },
  {
    version: 8,
    name: 'dividends and earnings',
    up(db) {
      db.exec(`
        -- Dividends per share by ex-date, from Yahoo's history and the
        -- exchanges' own data (which also give the pay date).
        CREATE TABLE dividend_events (
          asset_id INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
          ex_date TEXT NOT NULL,
          amount REAL NOT NULL,
          currency TEXT NOT NULL,
          pay_date TEXT,
          source TEXT NOT NULL,
          PRIMARY KEY (asset_id, ex_date)
        );
        CREATE TABLE earnings_dates (
          asset_id INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
          date TEXT NOT NULL,
          source TEXT NOT NULL,
          PRIMARY KEY (asset_id, date)
        );
        -- When each asset's upcoming events were last asked for.
        CREATE TABLE event_checks (
          asset_id INTEGER PRIMARY KEY REFERENCES assets(id) ON DELETE CASCADE,
          checked_at TEXT NOT NULL
        );
        -- Suggested dividends the owner said were not received.
        CREATE TABLE dismissed_dividends (
          account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
          asset_id INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
          ex_date TEXT NOT NULL,
          PRIMARY KEY (account_id, asset_id, ex_date)
        );
        -- How far back each asset's dividends were asked for, so the prices
        -- stored before dividends were kept are asked for once more.
        CREATE TABLE dividend_history_starts (
          asset_id INTEGER PRIMARY KEY REFERENCES assets(id) ON DELETE CASCADE,
          requested_from TEXT NOT NULL
        );
      `)
    }
  },
  {
    version: 9,
    name: 'owner view',
    up(db) {
      db.exec(`
        -- A company's figures per fiscal year end, or 'current' for figures
        -- as of the fetch, in the currency the source gives.
        CREATE TABLE asset_financials (
          asset_id INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
          period_end TEXT NOT NULL,
          field TEXT NOT NULL,
          value REAL NOT NULL,
          currency TEXT NOT NULL,
          source TEXT NOT NULL,
          PRIMARY KEY (asset_id, period_end, field)
        );
        CREATE TABLE financial_checks (
          asset_id INTEGER PRIMARY KEY REFERENCES assets(id) ON DELETE CASCADE,
          checked_at TEXT NOT NULL
        );
        -- The owner's own value per share, its date, and why they own it.
        ALTER TABLE assets ADD COLUMN value_estimate REAL;
        ALTER TABLE assets ADD COLUMN value_estimate_date TEXT;
        ALTER TABLE assets ADD COLUMN thesis TEXT;
      `)
    }
  },
  {
    version: 10,
    name: 'watchlist',
    up(db) {
      // The day an asset was put on the watchlist; null when it is not on it.
      db.exec('ALTER TABLE assets ADD COLUMN watched_since TEXT')
    }
  },
  {
    version: 11,
    name: 'tmx profiles and blanks',
    up(db) {
      // TMX blanks were stored as 0 and TSX shares had no TMX profile: look
      // again at the next refresh. What the owner typed is kept.
      db.exec(`
        DELETE FROM financial_checks WHERE asset_id IN (SELECT asset_id FROM asset_financials WHERE source = 'tmx');
        UPDATE assets SET profile_checked_at = NULL
        WHERE provider = 'yahoo' AND kind = 'stock' AND (upper(provider_id) LIKE '%.TO' OR upper(provider_id) LIKE '%.V') AND (sector IS NULL OR website IS NULL);
      `)
    }
  },
  {
    version: 12,
    name: 'adviser conversations',
    up(db) {
      db.exec(`
        -- A conversation with the Adviser and what it was opened from: the
        -- whole portfolio, an account or an asset (focus_id null for the
        -- portfolio). Deleting the account or asset keeps the conversation.
        CREATE TABLE adviser_conversations (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          title TEXT NOT NULL,
          focus_kind TEXT NOT NULL CHECK (focus_kind IN ('portfolio', 'account', 'asset')),
          focus_id INTEGER,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        CREATE INDEX adviser_conversations_focus ON adviser_conversations (focus_kind, focus_id);
        -- The owner's questions and the Adviser's answers, as shown; the
        -- figures it read are asked for again on each question.
        CREATE TABLE adviser_messages (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          conversation_id INTEGER NOT NULL REFERENCES adviser_conversations(id) ON DELETE CASCADE,
          role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
          content TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        CREATE INDEX adviser_messages_conversation ON adviser_messages (conversation_id, id);
      `)
    }
  },
  {
    version: 13,
    name: 'fund breakdowns',
    up(db) {
      db.exec(`
        -- How an ETF or fund's value spreads over sectors and countries, as
        -- the owner saved it from a fact sheet or by hand. as_of is the fact
        -- sheet's date; weights are percentages of the fund.
        CREATE TABLE asset_breakdowns (
          asset_id INTEGER PRIMARY KEY REFERENCES assets(id) ON DELETE CASCADE,
          as_of TEXT,
          source TEXT,
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        CREATE TABLE asset_breakdown_weights (
          asset_id INTEGER NOT NULL REFERENCES asset_breakdowns(asset_id) ON DELETE CASCADE,
          dimension TEXT NOT NULL CHECK (dimension IN ('sector', 'country')),
          name TEXT NOT NULL,
          weight REAL NOT NULL CHECK (weight >= 0 AND weight <= 100),
          PRIMARY KEY (asset_id, dimension, name)
        );
      `)
    }
  },
  {
    version: 14,
    name: 'market fund splits',
    up(db) {
      db.exec(`
        -- A TSX ETF's split as TMX Money gives it, kept apart from the owner's
        -- (asset_breakdowns), which always wins. reason is why it is not used
        -- (negative, other, total), null when it is.
        CREATE TABLE market_fund_splits (
          asset_id INTEGER PRIMARY KEY REFERENCES assets(id) ON DELETE CASCADE,
          source TEXT NOT NULL, fetched_at TEXT NOT NULL, reason TEXT
        );
        CREATE TABLE market_fund_split_weights (
          asset_id INTEGER NOT NULL REFERENCES market_fund_splits(asset_id) ON DELETE CASCADE,
          dimension TEXT NOT NULL CHECK (dimension IN ('sector', 'country')),
          name TEXT NOT NULL, weight REAL NOT NULL,
          PRIMARY KEY (asset_id, dimension, name)
        );
      `)
    }
  }
]

function ensureMigrationTable(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `)
}

function appliedVersions(db) {
  const rows = db.prepare('SELECT version FROM schema_migrations').all()
  return new Set(rows.map((row) => Number(row.version)))
}

function applyMigration(db, migration) {
  console.log(`Applying database migration ${migration.version}: ${migration.name}`)
  db.exec('BEGIN IMMEDIATE')
  try {
    migration.up(db)
    db.prepare('INSERT INTO schema_migrations (version, name) VALUES (?, ?)')
      .run(migration.version, migration.name)
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export function runMigrations(db, migrations = MIGRATIONS) {
  ensureMigrationTable(db)
  const applied = appliedVersions(db)
  const known = new Set(migrations.map((migration) => migration.version))

  // A database written by a newer Wealthai must not be opened by an older one.
  for (const version of applied) {
    if (!known.has(version)) {
      throw new Error(`Database has migration ${version}, which this version of Wealthai does not know. Upgrade Wealthai.`)
    }
  }

  for (const migration of migrations) {
    if (!applied.has(migration.version)) applyMigration(db, migration)
  }
}
