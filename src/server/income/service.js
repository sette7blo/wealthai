// Income: dividends suggested from market data, the dividend and earnings
// calendar, and each holding's yield and expected income. Reads the ledger and
// market data passed in; it writes only dismissed suggestions; an accepted
// suggestion is recorded as an ordinary dividend transaction. instruction.md 9.8.
import { createDismissedDividendRepository } from '../db/repositories/dismissed-dividends.js'
import { id, isoDate } from '../shared/fields.js'
import { httpError } from '../shared/http.js'
import { addDays, cadence, suggestions, trailing, unitsBefore, upcoming } from './dividends.js'
import { dividendRecord } from './record.js'

const DATE = /^\d{4}-\d{2}-\d{2}$/
const EPSILON = 1e-9
const FUNDS = new Set(['etf', 'fund'])

export function createIncomeService(db, { accountRows, assetRows, transactionRows, holdings, dividendEvents, earningsDates, estimatedEarnings = () => new Set(), earningsUnlisted = () => new Set(), fxTable, baseCurrency, today, fundChecks = () => new Map() }) {
  const dismissedRepository = createDismissedDividendRepository(db)

  const assetsById = () => new Map(assetRows().map((asset) => [asset.id, asset]))
  const accountsById = () => new Map(accountRows().map((account) => [account.id, account]))
  // One account, or the accounts counted in the whole portfolio.
  const inScope = (accountId, accounts = accountsById()) => (row) => accountId === null ? accounts.get(Number(row.account_id))?.inTotals !== false : Number(row.account_id) === accountId

  function suggestionList({ accountId = null } = {}) {
    const dismissed = new Set(dismissedRepository.all().map((row) => `${row.account_id}:${row.asset_id}:${row.ex_date}`))
    const assets = assetsById()
    const accounts = accountsById()
    const list = suggestions({ transactions: transactionRows().filter(inScope(accountId)), events: dividendEvents(), dismissed, today: today() })
    return {
      suggestions: list.filter((entry) => accounts.has(entry.accountId) && !accounts.get(entry.accountId).archived).map((entry) => ({
        ...entry,
        symbol: assets.get(entry.assetId)?.symbol ?? null,
        assetName: assets.get(entry.assetId)?.name ?? null,
        accountName: accounts.get(entry.accountId).name
      }))
    }
  }

  function dismiss(input = {}) {
    const accountId = id(input.accountId, 'accountId')
    const assetId = id(input.assetId, 'assetId')
    const exDate = isoDate(input.exDate, 'exDate')
    if (!accountsById().has(accountId)) throw httpError('accountId does not name an account', 400)
    if (!assetsById().has(assetId)) throw httpError('assetId does not name an asset', 400)
    dismissedRepository.add(accountId, assetId, exDate)
  }

  // Yield, yield on cost and the next 12 months, per holding and in total,
  // and apart for funds: what a fund pays out is not what it earns.
  function summary({ accountId = null } = {}) {
    const day = today()
    const portfolio = holdings({ accountId })
    const fx = fxTable()
    const currency = portfolio.currency
    const events = dividendEvents()
    const assets = assetsById()
    const rows = []
    // A total with an amount that cannot be converted is unknown, not smaller.
    let forwardBase = 0
    let valueBase = 0
    for (const holding of portfolio.holdings) {
      valueBase += holding.valueBase ?? 0
      const list = events.get(holding.asset.id) ?? []
      if (!list.length) continue
      const rhythm = cadence(list, day)
      const last = list.filter((event) => event.exDate <= day).at(-1) ?? list.at(-1)
      const toAsset = fx.rate(last.currency, holding.asset.currency)
      const toBase = fx.rate(last.currency, currency)
      const trailingPerUnit = trailing(list, day)
      const next = upcoming(list, day, addDays(day, 400))[0] ?? null
      const forward = rhythm ? rhythm.perYear * rhythm.last.amount * holding.quantity : 0
      const forwardInBase = toBase === null ? null : forward * toBase
      forwardBase = forwardInBase === null || forwardBase === null ? null : forwardBase + forwardInBase
      rows.push({
        assetId: holding.asset.id,
        symbol: holding.asset.symbol,
        name: holding.asset.name,
        currency: last.currency,
        fund: FUNDS.has(holding.asset.kind),
        perYear: rhythm?.perYear ?? null,
        trailingPerUnit,
        yield: holding.price && toAsset !== null ? (trailingPerUnit * toAsset) / holding.price : null,
        yieldOnCost: holding.averagePrice && toAsset !== null ? (trailingPerUnit * toAsset) / holding.averagePrice : null,
        forward,
        forwardBase: forwardInBase,
        next: next && { exDate: next.exDate, payDate: next.payDate, perUnit: next.amount, amount: next.amount * holding.quantity, estimated: next.estimated }
      })
    }
    const from = addDays(day, -365)
    const received = transactionRows().filter(inScope(accountId))
      .filter((t) => t.type === 'dividend' && t.date > from && t.date <= day)
      .map((t) => ({ fund: FUNDS.has(assets.get(Number(t.asset_id))?.kind), base: fx.convert(t.amount - (t.fee ?? 0), t.currency, currency, t.date) }))
    const total = (list, key) => list.reduce((sum, row) => (sum === null || row[key] === null ? null : sum + row[key]), 0)
    const receivedBase = total(received, 'base')
    const part = (fund) => ({ forwardBase: total(rows.filter((row) => row.fund === fund), 'forwardBase'), receivedBase: total(received.filter((row) => row.fund === fund), 'base') })
    // Whether a fund's price held up while it paid (instruction.md 9.17).
    const checks = fundChecks(rows.filter((row) => row.fund).map((row) => row.assetId))
    for (const row of rows) row.payout = checks.get(row.assetId)?.payout ?? null
    rows.sort((a, b) => (b.forwardBase ?? 0) - (a.forwardBase ?? 0))
    return { currency, asOf: day, holdings: rows, forwardBase, receivedBase, companies: part(false), funds: part(true), yield: valueBase > 0 && forwardBase !== null ? forwardBase / valueBase : null }
  }

  // The coming results of the stocks held (in the account, or the whole
  // portfolio) and watched, soonest first; the ones without a date, and why.
  function results({ accountId = null } = {}) {
    const day = today()
    const assets = assetsById()
    const stock = (assetId) => assets.get(assetId)?.kind === 'stock'
    const held = new Set(holdings({ accountId }).holdings.map((holding) => holding.asset.id).filter(stock))
    // Held anywhere, so a stock held in another account is not called watched.
    const heldAnywhere = new Set(accountRows().flatMap((account) => holdings({ accountId: account.id }).holdings.map((holding) => holding.asset.id)))
    const watched = [...assets.values()].filter((asset) => asset.kind === 'stock' && asset.watched && !held.has(asset.id) && !heldAnywhere.has(asset.id)).map((asset) => asset.id)
    const earnings = earningsDates()
    const estimated = estimatedEarnings()
    const unlisted = earningsUnlisted()
    const rows = []
    const undated = []
    for (const assetId of [...held, ...watched]) {
      const asset = assets.get(assetId)
      const base = { assetId, symbol: asset.symbol, name: asset.name, held: held.has(assetId) }
      const date = (earnings.get(assetId) ?? []).filter((value) => value >= day).sort()[0]
      if (date) rows.push({ ...base, date, estimated: estimated.has(`${assetId}:${date}`) })
      else undated.push({ ...base, reason: unlisted.has(assetId) ? 'noSource' : 'notAnnounced' })
    }
    rows.sort((a, b) => a.date.localeCompare(b.date) || a.symbol.localeCompare(b.symbol))
    undated.sort((a, b) => a.symbol.localeCompare(b.symbol))
    return { rows, undated }
  }

  // Ex-dates, payments, earnings and recorded dividends between two days.
  function calendar({ from = null, to = null, accountId = null } = {}) {
    const day = today()
    const start = from ?? addDays(day, -31)
    const end = to ?? addDays(day, 365)
    if (!DATE.test(start) || !DATE.test(end) || start > end) throw httpError('from and to must be dates (YYYY-MM-DD), from first', 400)
    if (Date.parse(end) - Date.parse(start) > 3 * 366 * 86_400_000) throw httpError('A calendar spans at most three years', 400)
    const portfolio = holdings({ accountId })
    const currency = portfolio.currency
    const fx = fxTable()
    const assets = assetsById()
    const events = dividendEvents()
    const earnings = earningsDates()
    const estimated = estimatedEarnings()
    const guess = (assetId, date) => (estimated.has(`${assetId}:${date}`) ? { estimated: true } : {})
    const transactions = transactionRows().filter(inScope(accountId))
    const held = new Map(portfolio.holdings.map((holding) => [holding.asset.id, holding]))
    const byAsset = new Map()
    for (const t of transactions) {
      if (t.asset_id === null) continue
      const key = Number(t.asset_id)
      if (!byAsset.has(key)) byAsset.set(key, new Map())
      const perAccount = byAsset.get(key)
      if (!perAccount.has(t.account_id)) perAccount.set(t.account_id, [])
      perAccount.get(t.account_id).push(t)
    }
    const unitsAt = (assetId, date) => [...(byAsset.get(assetId)?.values() ?? [])].reduce((sum, rows) => sum + unitsBefore(rows, date), 0)
    const entries = []
    const asset = (assetId) => ({ assetId, symbol: assets.get(assetId)?.symbol ?? null, name: assets.get(assetId)?.name ?? null })
    // Watched assets not held: their coming dates, without amounts, in the
    // whole portfolio's calendar only.
    // One held in an account left out of the totals is yours, not watched.
    const leftOutHeld = new Set(accountId ? [] : [...accountsById().values()].filter((account) => account.inTotals === false)
      .flatMap((account) => holdings({ accountId: account.id }).holdings.map((holding) => holding.asset.id)))
    const watching = new Set(accountId ? [] : [...assets.values()].filter((entry) => entry.watched && !held.has(entry.id) && !leftOutHeld.has(entry.id)).map((entry) => entry.id))
    for (const assetId of watching) {
      for (const event of upcoming(events.get(assetId) ?? [], day, end)) {
        const base = { ...asset(assetId), perUnit: event.amount, currency: event.currency, units: 0, amount: null, amountBase: null, estimated: event.estimated, watched: true }
        if (event.exDate >= start && event.exDate <= end) entries.push({ type: 'ex', date: event.exDate, ...base })
        if (event.payDate && event.payDate >= start && event.payDate <= end) entries.push({ type: 'pay', date: event.payDate, exDate: event.exDate, ...base })
      }
      for (const date of earnings.get(assetId) ?? []) if (date >= day && date >= start && date <= end) entries.push({ type: 'earnings', date, ...asset(assetId), ...guess(assetId, date), watched: true })
    }

    for (const [assetId, list] of events) {
      if (!byAsset.has(assetId)) continue
      const future = upcoming(list, day, end)
      for (const event of [...list.filter((entry) => entry.exDate <= day).map((entry) => ({ ...entry, estimated: false })), ...future]) {
        const units = event.exDate <= day ? unitsAt(assetId, event.exDate) : held.get(assetId)?.quantity ?? 0
        if (units <= EPSILON) continue
        const amount = units * event.amount
        const amountBase = fx.convert(amount, event.currency, currency) ?? null
        const base = { ...asset(assetId), perUnit: event.amount, currency: event.currency, units, amount, amountBase, estimated: event.estimated }
        if (event.exDate >= start && event.exDate <= end) entries.push({ type: 'ex', date: event.exDate, ...base })
        if (event.payDate && event.payDate >= start && event.payDate <= end) entries.push({ type: 'pay', date: event.payDate, exDate: event.exDate, ...base })
      }
    }
    for (const [assetId, dates] of earnings) {
      if (!held.has(assetId)) continue
      for (const date of dates) if (date >= start && date <= end) entries.push({ type: 'earnings', date, ...asset(assetId), ...guess(assetId, date) })
    }
    for (const t of transactions) {
      if (t.type !== 'dividend' || t.date < start || t.date > end) continue
      const amount = t.amount - (t.fee ?? 0)
      entries.push({ type: 'received', date: t.date, ...asset(Number(t.asset_id)), currency: t.currency, amount, amountBase: fx.convert(amount, t.currency, currency, t.date) ?? null, estimated: false })
    }
    const order = { received: 0, pay: 1, ex: 2, earnings: 3 }
    entries.sort((a, b) => a.date.localeCompare(b.date) || order[a.type] - order[b.type] || String(a.symbol).localeCompare(String(b.symbol)))
    return { currency, baseCurrency: baseCurrency(), from: start, to: end, entries }
  }

  // One asset's dividends and dates, held or not.
  function assetRecord(assetId) {
    const asset = assetsById().get(assetId)
    if (!asset) throw httpError('Asset not found', 404)
    const dismissed = new Set(dismissedRepository.all().map((row) => `${row.account_id}:${row.asset_id}:${row.ex_date}`))
    const record = dividendRecord({
      assetId,
      transactions: transactionRows().filter((t) => Number(t.asset_id) === assetId).filter(inScope(null)),
      events: dividendEvents().get(assetId) ?? [],
      earnings: earningsDates().get(assetId) ?? [],
      dismissed,
      today: today()
    })
    const accounts = accountsById()
    for (const entry of record.past) entry.owed = entry.owed.filter((due) => accounts.has(due.accountId) && !accounts.get(due.accountId).archived)
    // The next results date, when Nasdaq's data vendor only estimates it.
    const nextEarningsEstimated = record.earnings.length > 0 && estimatedEarnings().has(`${assetId}:${record.earnings[0]}`)
    return { assetId, symbol: asset.symbol, ...record, nextEarningsEstimated }
  }

  return { suggestions: suggestionList, dismiss, summary, calendar, results, assetRecord }
}
