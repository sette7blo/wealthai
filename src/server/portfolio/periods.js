// Realized results, dividends, interest and fees grouped by year, quarter or
// month. Every transaction is replayed (cost needs the whole past); only the
// events inside from..to are counted, each in the reporting currency at its
// own day's rate. Pure. instruction.md 9.6.
//
// The parts add up to the summary's totals: realized (sales less standalone
// fees), dividends after withholding, withheld, income (interest and
// rewards), and fees = trading + account fees + withheld.
import { applyTransaction, emptyPosition } from '../transactions/ledger.js'

export const GROUPS = ['year', 'quarter', 'month']

export function periodOf(date, group) {
  if (group === 'year') return date.slice(0, 4)
  if (group === 'month') return date.slice(0, 7)
  return `${date.slice(0, 4)}-Q${Math.floor((Number(date.slice(5, 7)) - 1) / 3) + 1}`
}

const emptyPeriod = (key) => ({
  period: key,
  realized: 0,
  dividendsGross: 0,
  withheld: 0,
  dividends: 0,
  income: 0,
  tradingFees: 0,
  accountFees: 0,
  fees: 0,
  assets: new Map()
})

// What one transaction changed in a position.
function delta(before, after) {
  return {
    realized: after.realizedBase - before.realizedBase,
    dividends: after.dividendsBase - before.dividendsBase,
    withheld: after.withheldBase - before.withheldBase,
    income: after.incomeBase - before.incomeBase,
    fees: after.feesBase - before.feesBase
  }
}

const snapshot = (position) => ({
  realizedBase: position.realizedBase,
  dividendsBase: position.dividendsBase,
  withheldBase: position.withheldBase,
  incomeBase: position.incomeBase,
  feesBase: position.feesBase
})

// transactions in date order; accounts: Map id -> { cost_method };
// assets: Map id -> asset (toAsset); fx: the FX table.
export function resultsByPeriod({ transactions, accounts, assets, fx, currency, group, from = '0000-01-01', to = '9999-12-31' }) {
  const warnings = new Set()
  const toBase = (amount, unit, date) => fx.convert(amount, unit, currency, date) ?? Number.NaN
  const periods = new Map()
  const positions = new Map()

  const periodFor = (date) => {
    const key = periodOf(date, group)
    if (!periods.has(key)) periods.set(key, emptyPeriod(key))
    return periods.get(key)
  }
  const add = (target, name, value, unit) => {
    if (!value) return
    if (Number.isFinite(value)) target[name] += value
    else warnings.add(`No exchange rate for ${unit}`)
  }

  for (const t of transactions) {
    const counted = t.date >= from && t.date <= to
    if (t.asset_id === null) {
      if (!counted) continue
      const period = periodFor(t.date)
      if (t.type === 'fee') {
        const fee = toBase(t.amount, t.currency, t.date)
        add(period, 'accountFees', fee, t.currency)
        add(period, 'realized', -fee, t.currency)
      }
      if (t.type === 'interest') add(period, 'income', toBase(t.amount - (t.fee ?? 0), t.currency, t.date), t.currency)
      continue
    }
    const key = `${t.account_id}:${t.asset_id}`
    if (!positions.has(key)) positions.set(key, emptyPosition())
    const position = positions.get(key)
    const before = snapshot(position)
    applyTransaction(position, t, accounts.get(Number(t.account_id))?.cost_method ?? 'average', toBase)
    if (!counted) continue
    const change = delta(before, position)
    const period = periodFor(t.date)
    add(period, 'realized', change.realized, t.currency)
    add(period, 'dividends', change.dividends, t.currency)
    add(period, 'withheld', change.withheld, t.currency)
    add(period, 'income', change.income, t.currency)
    // A standalone fee is an account cost; a fee on a trade is a trading cost.
    if (t.type === 'fee') add(period, 'accountFees', change.fees, t.currency)
    // Tax withheld on a dividend is counted as withheld, not as a fee.
    else if (t.type !== 'dividend') add(period, 'tradingFees', change.fees, t.currency)
    if (change.realized && Number.isFinite(change.realized)) {
      const assetId = Number(t.asset_id)
      period.assets.set(assetId, (period.assets.get(assetId) ?? 0) + change.realized)
    }
  }

  // A period with only buys in it has nothing to show.
  const list = [...periods.values()]
    .filter((period) => period.assets.size || ['realized', 'dividends', 'withheld', 'income', 'tradingFees', 'accountFees'].some((name) => Math.abs(period[name]) > 1e-9))
    .sort((a, b) => b.period.localeCompare(a.period))
    .map(({ assets: byAsset, ...period }) => ({
      ...period,
      dividendsGross: period.dividends + period.withheld,
      fees: period.tradingFees + period.accountFees,
      assets: [...byAsset].map(([id, realized]) => ({ asset: assets.get(id) ?? null, realized })).sort((a, b) => Math.abs(b.realized) - Math.abs(a.realized))
    }))

  const totals = emptyPeriod('total')
  delete totals.assets
  for (const period of list) {
    for (const name of Object.keys(totals)) if (name !== 'period') totals[name] += period[name]
  }
  return { periods: list, totals, warnings: [...warnings].sort() }
}
