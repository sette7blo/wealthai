// Migrations 18 on: a company's yearly figures and profile, looked for again
// when Wealthai starts using more of them. Kept apart from migrations.js so
// that file stays readable. Same rules: append only, never edit a released one.
export const FIGURE_MIGRATIONS = [
  {
    version: 18,
    name: 'plant and depreciation',
    up(db) {
      // Owner earnings now need plant and equipment and depreciation: every
      // stock's yearly figures are fetched again at the next refresh.
      db.exec('DELETE FROM financial_checks')
    }
  },
  {
    version: 19,
    name: 'otc receipt profiles',
    up(db) {
      // A US-style ticker with no country may be a receipt traded over the
      // counter, now found through its home listing: look it up again, with
      // its yearly figures, which bring the home listing's share count.
      db.exec(`
        DELETE FROM financial_checks WHERE asset_id IN (SELECT id FROM assets WHERE provider = 'yahoo' AND kind = 'stock' AND country IS NULL AND instr(provider_id, '.') = 0);
        UPDATE assets SET profile_checked_at = NULL WHERE provider = 'yahoo' AND kind = 'stock' AND country IS NULL AND instr(provider_id, '.') = 0;
      `)
    }
  },
  {
    version: 20,
    name: 'margins, operating earnings and interest',
    up(db) {
      // The business tests now need gross profit, operating earnings,
      // interest and tax: every stock's yearly figures are fetched again.
      db.exec('DELETE FROM financial_checks')
    }
  },
  {
    version: 21,
    name: 'working capital',
    up(db) {
      // Owner earnings now start from income and need the change in working
      // capital: every stock's yearly figures are fetched again.
      db.exec('DELETE FROM financial_checks')
    }
  },
  {
    version: 22,
    name: 'lease payments',
    up(db) {
      // Owner earnings take lease principal off for IFRS reporters: every
      // stock's yearly figures are fetched again.
      db.exec('DELETE FROM financial_checks')
    }
  },
  {
    version: 23,
    name: 'recurring one-time items',
    up(db) {
      // Income before one-time items is left out where they recur every
      // year: every stock's yearly figures are fetched again.
      db.exec('DELETE FROM financial_checks')
    }
  }
]
