# ADR 002: SQLite is the source of truth

## Status

Accepted

## Context

A tracker can store derived figures (holdings, cost, results) or work them out
from the history each time. Stored figures drift when a past trade is corrected.

## Decision

- All Wealthai data lives in one SQLite database, changed only through
  append-only migrations and raw SQL in `src/server/db/repositories/`.
- Only facts are stored: accounts, assets, transactions, daily prices and daily
  exchange rates. Holdings and results are never stored; they are replayed from
  transactions on every request (ADR 003).
- A backup is one file holding a consistent copy of the database.

## Consequences

- Correcting or deleting an old trade changes every figure after it, at once.
- Replaying is fast for a personal portfolio (thousands of transactions); a much
  larger history would need a cache keyed on the transactions, not stored totals.
