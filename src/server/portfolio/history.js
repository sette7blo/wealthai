// The portfolio day by day: transactions replayed up to each calendar day and
// valued at that day's close and rate. Pure; computed on request, never
// stored (ADR 003). instruction.md 9.4.
//
// - A day without a close uses the last earlier close; a day without a rate
//   uses the last earlier rate (the FX table does that).
// - A held asset with no close yet counts at its cost, with a warning.
// - Yahoo closes are split-adjusted back in time, so before a split the units
//   are scaled by the splits still to come; manual and other closes are not.
// - Flows are money into and out of positions, in the reporting currency at
//   the transaction day's rate: buys and fees paid in, sales, dividends and
//   interest paid out, transfers at that day's value. Cash in the account is
//   not a holding, so deposits and withdrawals are not flows.
// - An account that tracks cash holds it (cash.js): its flows are deposits
//   and withdrawals and securities transferred in or out; trades, income and
//   fees move money inside it.
import { applyTransaction, emptyPosition } from '../transactions/ledger.js'
import { externalFlow, settler } from './cash.js'

const EPSILON = 1e-9
const DAY = 86_400_000

export const RANGES = ['1m', 'ytd', '1y', '5y', 'max']

export const addDays = (date, days) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10)

function minusMonths(date, months) {
  const [year, month, day] = date.split('-').map(Number)
  const target = new Date(Date.UTC(year, month - 1 - months, 1))
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate()
  target.setUTCDate(Math.min(day, last))
  return target.toISOString().slice(0, 10)
}

// The first day a range shows, before clipping to the first trade.
export function rangeStart(range, today) {
  if (range === '1m') return minusMonths(today, 1)
  if (range === 'ytd') return `${today.slice(0, 4)}-01-01`
  if (range === '1y') return minusMonths(today, 12)
  if (range === '5y') return minusMonths(today, 60)
  return '0000-01-01'
}

// What one transaction moves into (inflow) or out of (outflow) positions.
// price: the asset's close that day in its own currency, or null.
function flowOf(t, convert, price, removed) {
  const fee = t.fee ?? 0
  const at = (value, currency = t.currency) => convert(value, currency, t.date)
  switch (t.type) {
    case 'buy': return { inflow: at(t.quantity * t.price + fee), outflow: 0 }
    case 'sell': return { inflow: 0, outflow: at(t.quantity * t.price - fee) }
    case 'transfer_in': return { inflow: at(t.quantity * (price ?? t.price), price === null ? t.currency : t.assetCurrency), outflow: 0 }
    case 'transfer_out': return { inflow: fee ? at(fee) : 0, outflow: at(removed * (price ?? t.price ?? 0), price === null ? t.currency : t.assetCurrency) }
    case 'dividend':
    case 'interest': return { inflow: 0, outflow: at(t.amount - fee) }
    case 'fee': return { inflow: at(t.amount), outflow: 0 }
    case 'deposit':
    case 'withdrawal': return { inflow: 0, outflow: 0 }
    default: return { inflow: fee ? at(fee) : 0, outflow: 0 }
  }
}

function lastCloseIndex(series, start, date) {
  let index = start
  while (index + 1 < series.length && series[index + 1][0] <= date) index += 1
  return index
}

// transactions: rows in date order ({ account_id, asset_id, type, date, ... });
// accounts: Map id -> { cost_method, track_cash }; assets: Map id -> { currency, provider };
// closes: Map assetId -> [[date, close]] in date order; fx: the FX table.
export function valueHistory({ transactions, accounts, assets, closes, fx, currency, from, to }) {
  const warnings = new Set()
  if (!transactions.length) return { from: null, to, opening: { value: 0, cost: 0, netDeposits: 0 }, points: [], warnings: [] }
  const first = transactions[0].date
  const start = from > first ? from : first

  const convert = (amount, unit, date) => {
    if (!amount) return 0
    const value = fx.convert(amount, unit, currency, date)
    if (value === null) {
      warnings.add(`No exchange rate for ${unit}`)
      return 0
    }
    return value
  }

  // One replay per account and asset; account-level cash moves share one.
  const groups = new Map()
  for (const t of transactions) {
    const key = `${t.account_id}:${t.asset_id ?? ''}`
    let group = groups.get(key)
    if (!group) {
      const asset = t.asset_id === null ? null : assets.get(Number(t.asset_id))
      group = {
        asset,
        method: accounts.get(Number(t.account_id))?.cost_method ?? 'average',
        rows: [],
        next: 0,
        position: emptyPosition(),
        series: asset ? closes.get(asset.id) ?? [] : [],
        closeAt: -1,
        splitFactor: 1
      }
      groups.set(key, group)
    }
    group.rows.push(t)
    if (t.type === 'split' && t.quantity > 0 && group.asset?.provider === 'yahoo') group.splitFactor *= t.quantity
  }

  const toBase = (amount, unit, date) => fx.convert(amount, unit, currency, date) ?? Number.NaN
  const tracked = (id) => Boolean(accounts.get(Number(id))?.track_cash)
  const settle = settler(transactions, { accountCurrency: (id) => accounts.get(id)?.currency, rate: (from, to, date) => fx.rate(from, to, date) })
  const cash = new Map()
  let netDeposits = 0
  let inflow = 0
  let outflow = 0
  let opening = { value: 0, cost: 0, netDeposits: 0 }
  const points = []

  for (let day = first; day <= to; day = addDays(day, 1)) {
    inflow = 0
    outflow = 0
    let value = 0
    let cost = 0
    for (const group of groups.values()) {
      const { asset, series } = group
      if (series.length) group.closeAt = lastCloseIndex(series, group.closeAt, day)
      const price = group.closeAt >= 0 ? series[group.closeAt][1] : null
      while (group.next < group.rows.length && group.rows[group.next].date <= day) {
        const t = group.rows[group.next]
        group.next += 1
        const held = group.position.quantity
        applyTransaction(group.position, t, group.method, toBase)
        if (t.type === 'split' && t.quantity > 0 && asset?.provider === 'yahoo') group.splitFactor /= t.quantity
        // Closes are adjusted for splits still to come; a unit today is worth
        // the close times those splits.
        const unitPrice = price === null ? null : price * group.splitFactor
        const removed = Math.min(t.quantity ?? 0, held)
        let flow
        if (tracked(t.account_id)) {
          const { unit, amount } = settle(t)
          const key = `${t.account_id}:${unit}`
          cash.set(key, { unit, amount: (cash.get(key)?.amount ?? 0) + amount })
          const external = externalFlow(t)
          const moved = t.type === 'transfer_in' || t.type === 'transfer_out' ? flowOf({ ...t, fee: 0, assetCurrency: asset?.currency ?? t.currency }, convert, unitPrice, removed) : { inflow: 0, outflow: 0 }
          flow = { inflow: moved.inflow + convert(external.inflow, t.currency, t.date), outflow: moved.outflow + convert(external.outflow, t.currency, t.date) }
        } else {
          flow = flowOf({ ...t, assetCurrency: asset?.currency ?? t.currency }, convert, unitPrice, removed)
        }
        inflow += flow.inflow
        outflow += flow.outflow
      }
      const { quantity, costBase } = group.position
      if (!asset || quantity <= EPSILON) continue
      if (Number.isFinite(costBase)) cost += costBase
      else warnings.add(`No exchange rate for ${asset.currency}`)
      if (price === null) {
        if (day >= start) warnings.add(`No price yet for ${asset.symbol} on some days; it counts at cost there`)
        if (Number.isFinite(costBase)) value += costBase
        continue
      }
      const rate = fx.rate(asset.currency, currency, day)
      if (rate === null) {
        warnings.add(`No exchange rate for ${asset.currency}`)
        continue
      }
      value += quantity * group.splitFactor * price * rate
    }
    for (const { unit, amount } of cash.values()) {
      if (Math.abs(amount) < 1e-9) continue
      const rate = fx.rate(unit, currency, day)
      if (rate === null) warnings.add(`No exchange rate for ${unit}`)
      else value += amount * rate
    }
    netDeposits += inflow - outflow
    if (day < start) opening = { value, cost, netDeposits }
    else points.push({ date: day, value, cost, netDeposits, inflow, outflow })
  }

  return { from: start, to, opening, points, warnings: [...warnings].sort() }
}
