// One asset's dividend record: five years of dividends per unit, each with
// the units held on its ex-date and whether it was recorded, its yearly
// totals, and its coming dividends and earnings dates. Pure. instruction.md 9.8.
import { addDays, cadence, suggestions, unitsBefore, upcoming } from './dividends.js'

const YEARS = 5

// transactions: this asset's rows, oldest first; events: its dividends, oldest
// first; dismissed: Set of `${accountId}:${assetId}:${exDate}`.
export function dividendRecord({ assetId, transactions, events, earnings = [], dismissed = new Set(), today }) {
  const since = addDays(today, -YEARS * 365)
  const byAccount = new Map()
  for (const t of transactions) {
    if (!byAccount.has(t.account_id)) byAccount.set(t.account_id, [])
    byAccount.get(t.account_id).push({ ...t, quantity: Number(t.quantity) })
  }
  const unitsOn = (exDate) => [...byAccount.values()].reduce((sum, rows) => sum + unitsBefore(rows, exDate), 0)
  const map = new Map([[assetId, events]])
  const owedAll = suggestions({ transactions, events: map, today })
  const owed = suggestions({ transactions, events: map, dismissed, today })

  const past = events.filter((event) => event.exDate > since && event.exDate <= today).map((event) => {
    const units = unitsOn(event.exDate)
    const due = owed.filter((entry) => entry.exDate === event.exDate)
    let status = 'recorded'
    if (units <= 0) status = 'not-held'
    else if ((event.payDate ?? event.exDate) > today) status = 'coming'
    else if (due.length) status = 'owed'
    else if (owedAll.some((entry) => entry.exDate === event.exDate)) status = 'dismissed'
    return { exDate: event.exDate, payDate: event.payDate ?? null, perUnit: event.amount, currency: event.currency, units, status, owed: due }
  }).reverse()

  // Per calendar year: dividends per unit and how many; the current year is partial.
  const years = new Map()
  for (const event of events) {
    if (event.exDate <= since || event.exDate > today) continue
    const year = Number(event.exDate.slice(0, 4))
    const entry = years.get(year) ?? { year, perUnit: 0, payments: 0, partial: year === Number(today.slice(0, 4)) }
    entry.perUnit += event.amount
    entry.payments += 1
    years.set(year, entry)
  }

  return {
    currency: events.at(-1)?.currency ?? null,
    perYear: cadence(events, today)?.perYear ?? null,
    years: [...years.values()].sort((a, b) => b.year - a.year),
    past,
    coming: upcoming(events, today, addDays(today, 365)).map((event) => ({ exDate: event.exDate, payDate: event.payDate ?? null, perUnit: event.amount, currency: event.currency, estimated: event.estimated })),
    earnings: earnings.filter((date) => date >= today).sort()
  }
}
