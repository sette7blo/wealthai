# Wealthai Roadmap

Direction and sequence only. **Detail lives in GitHub Issues**:
[open issues](https://github.com/sette7blo/wealthai/issues).

- This file answers *what order, and where are we?*
- An issue answers *what exactly, in which files, and how do we know it works?*

Neither duplicates the other. If a line here needs a paragraph, it needs an issue.

Product spec: [`docs/instruction.md`](docs/instruction.md). Where code lives:
[`docs/modules.md`](docs/modules.md). Read [`AGENTS.md`](AGENTS.md) first.

## Working agreement

Work is tracked as issues using the **Agent task** template:

| Label | Meaning |
|---|---|
| `needs-spec` | Captured, not yet actionable. Needs a brief before anyone codes. |
| `ready` | Spec'd well enough to start with no other context. |
| `priority: high` / `medium` / `low` | Ordering within `ready`. |
| `idea` | Not committed to. May never be built. |

Start a session with `gh issue list --repo sette7blo/wealthai --label ready`. One
issue, one PR, squash-merged with `Closes #N`. Milestones are releases, so
`[Unreleased]` in `CHANGELOG.md` is whatever is closed in the open milestone.

## Where we are

**Released:** `v0.2.0` (2026-12-09).

**Next:** `v0.3.0`, dividends, earnings and benchmarks: issues #4, #5, #6 (specs being written).

## Sequence

| Milestone | Scope | Status |
|---|---|---|
| `v0.1.0` | Accounts, assets (Yahoo, CoinGecko, manual), transactions with average and FIFO cost, CSV import, prices and ECB rates, holdings, realized and unrealized results, fees, dividends, allocation, privacy mode, read-only API keys, backup, per-account currencies, stock country and sector, asset logos | released |
| `v0.2.0` | Value and return over time (1M, YTD, 1Y, max), time-weighted and money-weighted return, a value chart, per-period realized results and fees, cash per account, five years of prices | released |
| `v0.3.0` | Dividend and earnings calendar with yield, ETF look-through for country and sector, benchmarks | planned |
| `v0.4.0` | The Adviser: an AI chat over the API (read only), portfolio analysis and asset research, like Setrai's Coach and Platai's Chef | planned |
| `v0.5.0` | Asset news, generated reports (PDF or share card), price and allocation alerts | planned |

## Standing constraints

- Every web app action is a REST endpoint; agents use only those.
- Transactions are the ledger; holdings and results are never stored.
- Only symbols leave the server for price lookups, never amounts.
- Every feature works without AI and without market data.
