// One year of each holding, from the ledger: its weight at the start and the
// end, how its price moved, and what it made in the year. For the yearly
// letter (instruction.md 9.19). Pure.
//
// Units and closes are treated as in history.js: Yahoo closes are adjusted
// for later splits, so units before a split are scaled by those still to
// come; a transfer moves units at that day's close, or the price it carries.
import { applyTransaction, emptyPosition } from '../transactions/ledger.js'

const EPSILON = 1e-9
const IN = new Set(['buy', 'transfer_in'])

const dayBefore = (date) => new Date(Date.parse(`${date}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10)

// The last close on or before a day, as { date, close }, or null.
function closeOn(series, day) {
  let found = null
  for (const [date, close] of series) {
    if (date > day) break
    found = { date, close }
  }
  return found
}

// transactions in date order; accounts, assets: Maps by id; closes: Map
// assetId -> [[date, close]]; points: the portfolio's days (history.js).
// Weights and gains are fractions of the whole portfolio.
export function yearRecord({ transactions, accounts, assets, closes, fx, currency, points, from, to }) {
  const before = dayBefore(from)
  const inYear = points.filter((point) => point.date >= from && point.date <= to)
  const startTotal = points.find((point) => point.date === before)?.value ?? 0
  const endTotal = inYear.at(-1)?.value ?? 0
  const convert = (amount, unit, date) => fx.convert(amount, unit, currency, date) ?? Number.NaN

  const groups = new Map()
  for (const t of transactions) {
    if (t.asset_id === null || t.date > to) continue
    const key = `${t.account_id}:${t.asset_id}`
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(t)
  }

  const rows = new Map()
  for (const group of groups.values()) {
    const asset = assets.get(Number(group[0].asset_id))
    if (!asset) continue
    const series = closes.get(asset.id) ?? []
    // Every split known, also after the year: the closes already carry them.
    const adjusts = asset.provider === 'yahoo'
    let factor = adjusts ? transactions.filter((t) => t.type === 'split' && t.quantity > 0 && String(t.account_id) === String(group[0].account_id) && Number(t.asset_id) === asset.id).reduce((all, t) => all * t.quantity, 1) : 1
    const value = (units, day) => {
      if (units <= EPSILON) return 0
      const close = closeOn(series, day)
      return close ? convert(units * factor * close.close, asset.currency, day) : Number.NaN
    }
    const position = emptyPosition()
    const row = rows.get(asset.id) ?? { asset, start: 0, end: 0, paidIn: 0, takenOut: 0, firstDate: null, units: 0 }
    let opened = false
    const open = () => {
      if (opened) return
      opened = true
      row.start += value(position.quantity, before)
    }
    for (const t of group) {
      if (t.date >= from) open()
      const held = position.quantity
      applyTransaction(position, t, accounts.get(Number(t.account_id))?.cost_method ?? 'average', convert)
      if (t.type === 'split' && t.quantity > 0 && adjusts) factor /= t.quantity
      if (t.date < from) continue
      const fee = t.fee ?? 0
      if (t.type === 'buy') row.paidIn += convert(t.quantity * t.price + fee, t.currency, t.date)
      else if (t.type === 'sell') row.takenOut += convert(t.quantity * t.price - fee, t.currency, t.date)
      else if (t.type === 'transfer_in' || t.type === 'transfer_out') {
        const units = t.type === 'transfer_in' ? t.quantity : Math.min(t.quantity, held)
        const close = closeOn(series, t.date)
        const moved = close ? convert(units * factor * close.close, asset.currency, t.date) : convert(units * (t.price ?? 0), t.currency, t.date)
        if (t.type === 'transfer_in') row.paidIn += moved
        else row.takenOut += moved
      } else if (t.type === 'dividend' || t.type === 'interest') row.takenOut += convert(t.amount - fee, t.currency, t.date)
      else if (t.type === 'fee') row.paidIn += convert(t.amount, t.currency, t.date)
      if (IN.has(t.type) && (row.firstDate === null || t.date < row.firstDate)) row.firstDate = t.date
    }
    open()
    row.end += value(position.quantity, to)
    row.units += position.quantity
    row.heldAtStart = Boolean(row.heldAtStart) || group.some((t) => t.date < from) && row.start !== 0
    rows.set(asset.id, row)
  }

  const share = (part, whole) => (Number.isFinite(part) && whole > 0 ? part / whole : null)
  const list = [...rows.values()]
    // Held at some point in the year.
    .filter((row) => row.start !== 0 || row.end !== 0 || row.paidIn !== 0 || row.units > EPSILON)
    .map((row) => {
      const series = closes.get(row.asset.id) ?? []
      // From the year's start, or from the first buy in it.
      const first = closeOn(series, row.heldAtStart ? before : row.firstDate ?? before)
      const last = closeOn(series, to)
      return {
        asset: row.asset,
        heldAtStart: row.heldAtStart,
        heldAtEnd: row.units > EPSILON,
        startWeight: row.heldAtStart ? share(row.start, startTotal) : 0,
        endWeight: row.units > EPSILON ? share(row.end, endTotal) : 0,
        price: last?.close ?? null,
        priceFrom: first?.date ?? null,
        priceChange: first && last && first.close > 0 ? last.close / first.close - 1 : null,
        // What it made in the year, dividends in and costs out, over what the
        // portfolio is worth at its end: money added late in a year would
        // blow up a share of the year's average or opening value.
        gainOfPortfolio: share(row.end - row.start - row.paidIn + row.takenOut, endTotal)
      }
    })
    .sort((a, b) => (b.endWeight ?? 0) - (a.endWeight ?? 0) || a.asset.symbol.localeCompare(b.asset.symbol))
  const cashEnd = share(endTotal - list.reduce((sum, row) => sum + (row.endWeight ?? 0) * endTotal, 0), endTotal)
  return { from, to, holdings: list, cashShare: cashEnd !== null && cashEnd > 1e-6 && list.every((row) => row.endWeight !== null) ? cashEnd : null }
}
