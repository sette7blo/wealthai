// Dividend arithmetic, pure: units held on an ex-date, suggested dividends,
// the payment cadence, the next payments and the trailing 12 months.
// instruction.md 9.8.
// - Holders of record are those who held the units at the close before the
//   ex-date: trades dated before the ex-date count, trades on it do not.
// - Yahoo's amounts are adjusted for later splits, like its closes; the amount
//   paid then is the adjusted one times the splits recorded since.
// - A recorded dividend covers the latest ex-date before it whose payment
//   window (pay date, or ex-date + 30 days, plus 45 days) it falls in.

const EPSILON = 1e-9
const DAY = 86_400_000
const PAY_WINDOW_DAYS = 45
const UNKNOWN_PAY_DAYS = 30
const FREQUENCIES = [1, 2, 4, 12]

export const addDays = (date, days) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10)
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY)

function median(values) {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

// rows: one account's transactions of one asset, oldest first.
export function unitsBefore(rows, date) {
  let units = 0
  for (const t of rows) {
    if (t.date >= date) break
    if (t.type === 'buy' || t.type === 'transfer_in' || t.type === 'reward') units += t.quantity
    else if (t.type === 'sell' || t.type === 'transfer_out') units -= t.quantity
    else if (t.type === 'split' && t.quantity > 0) units *= t.quantity
  }
  return units > EPSILON ? units : 0
}

// The amount per unit as paid on the ex-date.
export function paidPerUnit(event, rows) {
  if (event.source !== 'yahoo') return event.amount
  let factor = 1
  for (const t of rows) if (t.type === 'split' && t.quantity > 0 && t.date >= event.exDate) factor *= t.quantity
  return event.amount * factor
}

const windowEnd = (event) => addDays(event.payDate ?? addDays(event.exDate, UNKNOWN_PAY_DAYS), PAY_WINDOW_DAYS)

// Ex-dates of one account and asset already covered by a recorded dividend.
export function coveredExDates(events, dividends) {
  const covered = new Set()
  for (const dividend of dividends) {
    let match = null
    for (const event of events) {
      if (event.exDate <= dividend.date && dividend.date <= windowEnd(event) && (!match || event.exDate > match.exDate)) match = event
    }
    if (match) covered.add(match.exDate)
  }
  return covered
}

// Dividends paid on units held but not recorded, newest first.
// transactions: all rows, oldest first; events: Map assetId -> events;
// dismissed: Set of `${accountId}:${assetId}:${exDate}`.
export function suggestions({ transactions, events, dismissed = new Set(), today }) {
  const groups = new Map()
  for (const t of transactions) {
    if (t.asset_id === null || t.asset_id === undefined) continue
    const key = `${t.account_id}:${t.asset_id}`
    if (!groups.has(key)) groups.set(key, { accountId: Number(t.account_id), assetId: Number(t.asset_id), rows: [] })
    groups.get(key).rows.push({ ...t, quantity: Number(t.quantity) })
  }
  const found = []
  for (const { accountId, assetId, rows } of groups.values()) {
    const list = events.get(assetId) ?? []
    if (!list.length) continue
    const recorded = rows.filter((t) => t.type === 'dividend')
    const covered = coveredExDates(list, recorded)
    const last = recorded.at(-1)
    const withheldShare = last && last.amount > 0 ? (last.fee ?? 0) / last.amount : 0
    for (const event of list) {
      const date = event.payDate ?? event.exDate
      if (event.exDate > today || date > today || covered.has(event.exDate)) continue
      if (dismissed.has(`${accountId}:${assetId}:${event.exDate}`)) continue
      const units = unitsBefore(rows, event.exDate)
      if (units <= 0) continue
      const perUnit = paidPerUnit(event, rows)
      const amount = Math.round(units * perUnit * 100) / 100
      if (amount < 0.01) continue
      found.push({
        accountId, assetId, exDate: event.exDate, payDate: event.payDate, date, units, perUnit,
        currency: event.currency, amount, withheld: Math.round(amount * withheldShare * 100) / 100,
        // Converted from the home listing's dividend: not what the broker paid.
        estimated: event.source === 'home'
      })
    }
  }
  return found.sort((a, b) => b.date.localeCompare(a.date) || a.assetId - b.assetId)
}

// How often an asset pays, from its last three years: payments a year, the
// usual gap and the usual days from ex-date to payment. Null if it has
// stopped paying (nothing for one and a half gaps).
export function cadence(events, today) {
  const recent = events.filter((event) => event.exDate <= today && event.exDate > addDays(today, -3 * 365))
  if (!recent.length) return null
  const gaps = recent.slice(1).map((event, index) => daysBetween(recent[index].exDate, event.exDate)).filter((gap) => gap > 0)
  const gap = median(gaps) ?? 365
  const perYear = FREQUENCIES.reduce((best, n) => (Math.abs(365 / n - gap) < Math.abs(365 / best - gap) ? n : best), 1)
  const usualGap = Math.round(365 / perYear)
  const last = recent.at(-1)
  if (daysBetween(last.exDate, today) > usualGap * 1.5) return null
  const lags = events.filter((event) => event.payDate).map((event) => daysBetween(event.exDate, event.payDate)).filter((lag) => lag >= 0 && lag < 120)
  return { perYear, gap: usualGap, payLag: median(lags), last }
}

// Known upcoming dividends, then estimated ones from the cadence, with an
// ex-date up to `until`.
export function upcoming(events, today, until) {
  const known = events.filter((event) => event.exDate > today && event.exDate <= until).map((event) => ({ ...event, estimated: false }))
  const rhythm = cadence(events, today)
  if (!rhythm) return known
  const latest = events.at(-1)
  const estimated = []
  let exDate = addDays(latest.exDate, rhythm.gap)
  while (exDate <= until) {
    if (exDate > today) {
      estimated.push({
        exDate,
        payDate: rhythm.payLag === null ? null : addDays(exDate, Math.round(rhythm.payLag)),
        amount: latest.amount, currency: latest.currency, source: latest.source, estimated: true
      })
    }
    exDate = addDays(exDate, rhythm.gap)
  }
  return [...known, ...estimated]
}

// Dividends per unit with an ex-date in the last 12 months.
export function trailing(events, today) {
  const from = addDays(today, -365)
  return events.filter((event) => event.exDate > from && event.exDate <= today).reduce((sum, event) => sum + event.amount, 0)
}
