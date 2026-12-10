// Migrations 13 on: what a fund holds, kept apart from migrations.js so that
// file stays readable. Same rules: append only, never edit a released one.
export const FUND_MIGRATIONS = [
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
  },
  {
    version: 15,
    name: 'fund holdings',
    up(db) {
      db.exec(`
        -- A fund's largest holdings as its fact sheet lists them, saved with
        -- its split. symbol only when the fact sheet gives one.
        CREATE TABLE asset_breakdown_holdings (
          asset_id INTEGER NOT NULL REFERENCES asset_breakdowns(asset_id) ON DELETE CASCADE,
          position INTEGER NOT NULL,
          name TEXT NOT NULL,
          symbol TEXT,
          weight REAL NOT NULL CHECK (weight > 0 AND weight <= 100),
          PRIMARY KEY (asset_id, position)
        );
      `)
    }
  }
]
