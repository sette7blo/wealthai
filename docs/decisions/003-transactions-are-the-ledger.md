# ADR 003: Transactions are the ledger

## Status

Accepted

## Context

Ghostfolio-style trackers derive everything from activities; others let the user
type a holding's quantity and cost directly. Typed holdings are quick to start but
cannot explain a realized gain, a fee total or a dividend history, and they break
as soon as a trade is added later.

## Decision

- Holdings, average cost, realized and unrealized results, fees, dividends and
  income are replayed from transactions by a pure ledger
  (`src/server/transactions/ledger.js`), per account and asset, oldest first.
- Each account chooses its cost method: average cost or FIFO.
- Buy fees are part of the cost; sell fees come off the proceeds. A transfer
  moves units at cost without a gain. A split changes units, not cost.
- Every amount is also kept in the base currency at the ECB rate of the
  transaction's day, so results include currency effects.
- No change may leave an account selling more than it held on any day: every
  create, edit, delete and import replays the positions it touches first.
- A starting position is entered as a buy (or a transfer in) at its cost.

## Consequences

- The numbers can always be traced back to the transactions behind them.
- Entering history takes longer than typing a balance; the CSV import, with a
  preview and duplicate detection, is how that cost is kept low.
