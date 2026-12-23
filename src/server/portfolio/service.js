// The portfolio: positions replayed from transactions, valued at the latest
// prices and added up in one reporting currency: the base currency for the
// whole portfolio, the account's own currency for one account. The *Base
// figures are in that reporting currency. Read only. instruction.md 9.
import { replay } from '../transactions/ledger.js'
import { allocation } from './allocation.js'
import { underlying } from './underlying.js'
import { mirror, totalReturnIndex, yearly } from './benchmark.js'
import { cashBalances, settler } from './cash.js'
import { cashGaps, entryWarnings, unusualTrades } from './entry-checks.js'
import { MARGIN_WANTED } from './checklist.js'
import { COMPARE_MAX, COMPARE_MIN, compareCompanies } from './compare.js'
import { createOwnerViews } from './owner-views.js'
import { RANGES, rangeStart, valueHistory } from './history.js'
import { GROUPS, resultsByPeriod } from './periods.js'
import { rangeReturns, growthIndex, rebase } from './returns.js'
import { purchaseEffect } from './purchase.js'
import { yearRecord } from './year-record.js'
import { httpError } from '../shared/http.js'

const EPSILON = 1e-9
const DATE = /^\d{4}-\d{2}-\d{2}$/

// One account's rows, or for the whole portfolio those of the accounts
// counted in it; every account's when asked (the account list).
const inScope = (accountId, accounts, every = false) => (row) => accountId !== null
  ? Number(row.account_id) === accountId
  : every || accounts.get(Number(row.account_id))?.in_totals !== 0

function finiteOrNull(value) {
  return Number.isFinite(value) ? value : null
}

export function createPortfolioService({ accountRows, assetRows, transactionRows, quotes, closes = () => new Map(), today = () => new Date().toISOString().slice(0, 10), fxTable, baseCurrency, toAsset, toAccount, benchmarkAssetId = () => null, dividendEvents = () => new Map(), companyFigures = () => new Map(), earningsDates = () => new Map(), estimatedEarnings = () => new Set(), bondYield = () => null, marginWanted = () => undefined, ownerValues = () => [], breakdowns = () => new Map() }) {
  function compute({ accountId = null, every = false } = {}) {
    const accounts = new Map(accountRows().map((row) => [Number(row.id), row]))
    const base = accountId !== null && accounts.has(accountId) ? accounts.get(accountId).currency : baseCurrency()
    const fx = fxTable()
    const toBase = (value, currency, date) => fx.convert(value, currency, base, date) ?? Number.NaN
    const assets = new Map(assetRows().map((row) => [Number(row.id), toAsset(row)]))
    const prices = quotes()
    const warnings = new Set()

    // Group by account and asset; account-level cash moves keep asset null.
    const groups = new Map()
    const rows = transactionRows().filter(inScope(accountId, accounts, every))
    for (const row of rows) {
      const key = `${row.account_id}:${row.asset_id ?? ''}`
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key).push(row)
    }

    const totals = { realizedBase: 0, dividendsBase: 0, withheldBase: 0, incomeBase: 0, feesBase: 0, depositsBase: 0, withdrawalsBase: 0 }
    const addTotal = (name, value, what) => {
      if (Number.isFinite(value)) totals[name] += value
      else warnings.add(`No exchange rate for ${what}`)
    }
    const byAsset = new Map()

    for (const rows of groups.values()) {
      const account = accounts.get(Number(rows[0].account_id))
      const assetId = rows[0].asset_id === null ? null : Number(rows[0].asset_id)
      if (assetId === null) {
        for (const t of rows) {
          const value = toBase(t.amount - t.fee, t.currency, t.date)
          if (t.type === 'deposit') addTotal('depositsBase', value, t.currency)
          if (t.type === 'withdrawal') addTotal('withdrawalsBase', value, t.currency)
          if (t.type === 'interest') addTotal('incomeBase', value, t.currency)
          if (t.type === 'fee') {
            addTotal('feesBase', toBase(t.amount, t.currency, t.date), t.currency)
            addTotal('realizedBase', -toBase(t.amount, t.currency, t.date), t.currency)
          }
        }
        continue
      }
      const asset = assets.get(assetId)
      const position = replay(rows, { method: account.cost_method, toBase })
      for (const name of ['realizedBase', 'dividendsBase', 'withheldBase', 'incomeBase', 'feesBase']) addTotal(name, position[name], asset.currency)
      const holding = byAsset.get(assetId) ?? { asset, quantity: 0, cost: 0, costBase: 0, realizedBase: 0, dividendsBase: 0, accounts: [] }
      holding.quantity += position.quantity
      holding.cost += position.cost
      holding.costBase += position.costBase
      holding.realizedBase += position.realizedBase
      holding.dividendsBase += position.dividendsBase
      if (position.quantity > EPSILON) holding.accounts.push({ accountId: Number(account.id), quantity: position.quantity, costBase: position.costBase })
      byAsset.set(assetId, holding)
    }

    const holdings = [...byAsset.values()].map((holding) => {
      const quote = prices.get(holding.asset.id) ?? null
      const open = holding.quantity > EPSILON
      if (open && !quote) warnings.add(`No price for ${holding.asset.symbol}`)
      const rate = fx.rate(holding.asset.currency, base)
      if (open && rate === null) warnings.add(`No exchange rate for ${holding.asset.currency}`)
      const value = quote ? holding.quantity * quote.price : null
      const valueBase = value !== null && rate !== null ? value * rate : null
      const previousBase = quote?.previous !== null && quote?.previous !== undefined && rate !== null ? holding.quantity * quote.previous * rate : null
      return {
        asset: holding.asset,
        quantity: holding.quantity,
        averagePrice: open ? holding.cost / holding.quantity : null,
        cost: holding.cost,
        costBase: finiteOrNull(holding.costBase),
        price: quote?.price ?? null,
        priceDate: quote?.date ?? null,
        value,
        valueBase,
        unrealizedBase: valueBase !== null && Number.isFinite(holding.costBase) ? valueBase - holding.costBase : null,
        dayChangeBase: valueBase !== null && previousBase !== null ? valueBase - previousBase : null,
        realizedBase: finiteOrNull(holding.realizedBase),
        dividendsBase: finiteOrNull(holding.dividendsBase),
        accounts: holding.accounts.map((entry) => ({
          ...entry,
          costBase: finiteOrNull(entry.costBase),
          valueBase: quote && rate !== null ? entry.quantity * quote.price * rate : null
        }))
      }
    })

    // Cash of the accounts that track it, per currency, at today's rate.
    const cash = []
    const settle = settler(rows, { accountCurrency: (id) => accounts.get(id)?.currency, rate: (from, to, date) => fx.rate(from, to, date) })
    for (const [id, byCurrency] of cashBalances(rows, (id) => Boolean(accounts.get(id)?.track_cash), settle)) {
      for (const [unit, amount] of byCurrency) {
        if (Math.abs(amount) < 0.005) continue
        const rate = fx.rate(unit, base)
        if (rate === null) warnings.add(`No exchange rate for ${unit}`)
        if (amount < 0) warnings.add(`Cash in ${accounts.get(id).name} (${unit}) is below zero; record a deposit`)
        cash.push({ accountId: id, accountName: accounts.get(id).name, currency: unit, amount, valueBase: rate === null ? null : amount * rate })
      }
    }
    cash.sort((a, b) => (b.valueBase ?? 0) - (a.valueBase ?? 0))

    const open = holdings.filter((holding) => holding.quantity > EPSILON)
    const sum = (list, name) => list.reduce((total, item) => total + (item[name] ?? 0), 0)
    const cashBase = sum(cash, 'valueBase')
    const valueBase = sum(open, 'valueBase') + cashBase
    for (const holding of open) holding.weight = valueBase > 0 && holding.valueBase !== null ? holding.valueBase / valueBase : null
    const valued = open.filter((holding) => holding.valueBase !== null && holding.costBase !== null)
    const costBase = sum(valued, 'costBase')
    const unrealizedBase = sum(valued, 'unrealizedBase')
    const names = new Map([...accounts.values()].map((row) => [Number(row.id), row.name]))
    const withCash = [...open, ...cash.map((entry) => ({
      asset: { kind: 'cash', currency: entry.currency, country: null, sector: null },
      valueBase: entry.valueBase,
      accounts: [{ accountId: entry.accountId, valueBase: entry.valueBase }]
    }))]
    const splits = breakdowns()

    return {
      baseCurrency: baseCurrency(),
      currency: base,
      asOf: open.reduce((latest, holding) => (holding.priceDate && holding.priceDate > latest ? holding.priceDate : latest), '') || null,
      holdings: open.sort((a, b) => (b.valueBase ?? -1) - (a.valueBase ?? -1)),
      closed: holdings.filter((holding) => holding.quantity <= EPSILON),
      cash,
      summary: {
        valueBase,
        cashBase,
        costBase,
        unrealizedBase,
        unrealizedPct: costBase > 0 ? unrealizedBase / costBase : null,
        dayChangeBase: sum(open, 'dayChangeBase'),
        ...totals,
        // Everything made: on paper, sold, paid out, minus costs on their own.
        totalReturnBase: unrealizedBase + totals.realizedBase + totals.dividendsBase + totals.incomeBase
      },
      allocation: allocation(withCash, names, splits),
      underlying: underlying(withCash, splits),
      warnings: [...warnings].sort(),
      names
    }
  }

  function summary(options) {
    const { names, holdings, closed, ...rest } = compute(options)
    return { ...rest, holdings: holdings.slice(0, 10) }
  }

  function holdings(options = {}) {
    const result = compute(options)
    return { baseCurrency: result.baseCurrency, currency: result.currency, asOf: result.asOf, holdings: result.holdings, cash: result.cash, closed: options.closed ? result.closed : [], warnings: result.warnings }
  }

  // One asset across accounts: the consolidated line and each account's part.
  function assetPosition(assetId) {
    const result = compute()
    const holding = [...result.holdings, ...result.closed].find((entry) => entry.asset.id === assetId) ?? null
    // Accounts left out of the totals that have this asset's transactions,
    // so the page can say where they are rather than that there are none.
    const rows = accountRows()
    const traded = new Set(transactionRows().filter((row) => Number(row.asset_id) === assetId).map((row) => Number(row.account_id)))
    const leftOut = rows.filter((row) => !row.in_totals && traded.has(Number(row.id))).map((row) => ({ id: Number(row.id), name: row.name }))
    return { baseCurrency: result.baseCurrency, holding, accounts: holding?.accounts.map((entry) => ({ ...entry, account: toAccount(rows.find((row) => Number(row.id) === entry.accountId)) })) ?? [], leftOut }
  }

  // What the owner looks at before buying. instruction.md 9.16.
  function purchase(assetId, quantity = null) {
    const { asset, price, marginOfSafety, valueReview, checklist, fundCheck, bondYield: bond } = ownerView(assetId)
    const { holdings: held, summary: totals, currency } = compute()
    const rate = fxTable().rate(asset.currency, currency)
    return {
      assetId, price, priceDate: quotes().get(assetId)?.date ?? null, currency: asset.currency, baseCurrency: currency,
      valueEstimate: asset.valueEstimate, marginOfSafety, valueReview, marginWanted: marginWanted() ?? MARGIN_WANTED, checklist, fundCheck, bondYield: bond, quantity,
      ...purchaseEffect({ quantity, priceBase: price === null || rate === null ? null : price * rate, heldBase: held.find((entry) => entry.asset.id === assetId)?.valueBase ?? (held.some((entry) => entry.asset.id === assetId) ? null : 0), totalBase: totals.valueBase, cashBase: totals.cashBase })
    }
  }

  // Each account's value, cost and result in its own currency, plus its value
  // in the base currency for its share of the whole.
  // An account left out of the totals has no share. instruction.md 4.
  function accounts() {
    const result = compute({ every: true })
    const per = new Map()
    for (const holding of result.holdings) {
      for (const entry of holding.accounts) {
        const current = per.get(entry.accountId) ?? { valueBase: 0, costBase: 0, holdings: 0 }
        current.valueBase += entry.valueBase ?? 0
        current.costBase += entry.costBase ?? 0
        current.holdings += 1
        per.set(entry.accountId, current)
      }
    }
    for (const entry of result.cash) {
      const current = per.get(entry.accountId) ?? { valueBase: 0, costBase: 0, holdings: 0 }
      current.valueBase += entry.valueBase ?? 0
      current.cashBase = (current.cashBase ?? 0) + (entry.valueBase ?? 0)
      per.set(entry.accountId, current)
    }
    const rows = accountRows()
    const counted = rows.filter((row) => row.in_totals).reduce((total, row) => total + (per.get(Number(row.id))?.valueBase ?? 0), 0)
    return {
      baseCurrency: result.baseCurrency,
      accounts: rows.map((row) => {
        const figures = per.get(Number(row.id)) ?? { valueBase: 0, costBase: 0, holdings: 0 }
        const own = figures.holdings || figures.cashBase !== undefined ? compute({ accountId: Number(row.id) }).summary : null
        return {
          ...toAccount(row),
          valueBase: figures.valueBase,
          costBase: figures.costBase,
          holdings: figures.holdings,
          cashBase: figures.cashBase ?? 0,
          cash: own?.cashBase ?? 0,
          unrealizedBase: figures.valueBase - (figures.cashBase ?? 0) - figures.costBase,
          value: own?.valueBase ?? 0,
          cost: own?.costBase ?? 0,
          unrealized: own?.unrealizedBase ?? 0,
          share: !row.in_totals ? null : counted > 0 ? figures.valueBase / counted : 0
        }
      })
    }
  }

  // The replayed day-by-day series for a range, in the reporting currency.
  function series({ range = 'max', accountId = null } = {}) {
    if (!RANGES.includes(range)) throw httpError(`range must be one of ${RANGES.join(', ')}`, 400)
    const accounts = new Map(accountRows().map((row) => [Number(row.id), row]))
    const currency = accountId !== null && accounts.has(accountId) ? accounts.get(accountId).currency : baseCurrency()
    const to = today()
    const transactions = transactionRows().filter(inScope(accountId, accounts))
    const assets = new Map(assetRows().map((row) => [Number(row.id), toAsset(row)]))
    const allCloses = closes(to)
    const fx = fxTable()
    const result = valueHistory({ transactions, accounts, assets, closes: allCloses, fx, currency, from: rangeStart(range, to), to })
    return { baseCurrency: baseCurrency(), currency, range, ...result, benchmarkIndex: benchmarkIndex(result.points, { assets, closes: allCloses, fx, currency }) }
  }

  // The benchmark's total return index on each of the points' days, or null
  // when none is chosen. instruction.md 9.9.
  function benchmarkIndex(points, { assets, closes: allCloses, fx, currency }) {
    const id = benchmarkAssetId()
    const asset = id === null ? null : assets.get(id)
    if (!asset) return null
    const dividends = (dividendEvents().get(id) ?? []).filter((event) => event.currency === asset.currency)
    return {
      asset: { id: asset.id, symbol: asset.symbol, name: asset.name },
      values: totalReturnIndex({ days: points.map((point) => point.date), closes: allCloses.get(id) ?? [], dividends, rate: (day) => fx.rate(asset.currency, currency, day) })
    }
  }

  // Entries that make the returns wrong, for the owner to check.
  function entryChecks({ accountId = null } = {}) {
    const accounts = new Map(accountRows().map((row) => [Number(row.id), row]))
    const assets = new Map(assetRows().map((row) => [Number(row.id), toAsset(row)]))
    const transactions = transactionRows().filter(inScope(accountId, accounts))
    return { trades: unusualTrades(transactions, assets, closes(today())), cash: cashGaps(transactions, accounts, fxTable()) }
  }

  function history(options) {
    const { opening, points, benchmarkIndex: index, ...rest } = series(options)
    if (rest.from) rest.warnings = [...rest.warnings, ...entryWarnings(entryChecks(options), rest.from)]
    const last = points.at(-1)
    // What the range made: the change in value less the money put in.
    const gain = last ? last.value - opening.value - (last.netDeposits - opening.netDeposits) : 0
    const returns = rest.from ? rangeReturns(rest.from, opening, points) : { timeWeighted: null, moneyWeighted: null, annualised: false }
    // The benchmark under the same flows, and its return over the range from
    // the range's start (or its first price).
    const growth = growthIndex(opening, points)
    const benchmark = index && {
      asset: index.asset,
      values: mirror(points, index.values),
      growth: rebase(index.values, growth),
      timeWeighted: (() => {
        const first = index.values.findIndex((value) => value !== null)
        return first >= 0 && index.values.at(-1) ? index.values.at(-1) / index.values[first] - 1 : null
      })(),
      from: points[index.values.findIndex((value) => value !== null)]?.date ?? null
    }
    return { ...rest, gain, returns, benchmark: benchmark ?? null, points: points.map(({ date, value, cost, netDeposits }, i) => ({ date, value, cost, netDeposits, growth: growth[i] })) }
  }

  // Each calendar year's return next to the benchmark's. instruction.md 9.9.
  function years({ accountId = null } = {}) {
    const { opening, points, benchmarkIndex: index, currency } = series({ range: 'max', accountId })
    return { baseCurrency: baseCurrency(), currency, benchmark: index?.asset ?? null, ...yearly({ opening, points, index: index?.values ?? null, today: today() }) }
  }

  // Realized results, income and fees per year, quarter or month.
  function periods({ group = 'year', from = null, to = null, accountId = null } = {}) {
    if (!GROUPS.includes(group)) throw httpError(`group must be one of ${GROUPS.join(', ')}`, 400)
    for (const [name, value] of [['from', from], ['to', to]]) {
      if (value !== null && (!DATE.test(value) || Number.isNaN(Date.parse(value)))) throw httpError(`${name} must be a date (YYYY-MM-DD)`, 400)
    }
    if (from && to && from > to) throw httpError('from must be on or before to', 400)
    const accounts = new Map(accountRows().map((row) => [Number(row.id), row]))
    const currency = accountId !== null && accounts.has(accountId) ? accounts.get(accountId).currency : baseCurrency()
    const transactions = transactionRows().filter(inScope(accountId, accounts))
    const assets = new Map(assetRows().map((row) => [Number(row.id), toAsset(row)]))
    const result = resultsByPeriod({ transactions, accounts, assets, fx: fxTable(), currency, group, from: from ?? undefined, to: to ?? undefined })
    return { baseCurrency: baseCurrency(), currency, group, from, to, ...result }
  }

  // Each holding over one year, up to `to`. instruction.md 9.19.
  function holdingYear({ from, to }) {
    const accounts = new Map(accountRows().map((row) => [Number(row.id), row]))
    const assets = new Map(assetRows().map((row) => [Number(row.id), toAsset(row)]))
    const transactions = transactionRows().filter(inScope(null, accounts))
    const { points, currency } = series({ range: 'max' })
    return { currency, ...yearRecord({ transactions, accounts, assets, closes: closes(to), fx: fxTable(), currency, points, from, to }) }
  }

  const { ownerView, lookThrough, watchlist, fundChecks, valueStates } = createOwnerViews({ compute, assetRows, toAsset, quotes, fxTable, companyFigures, dividendEvents, earningsDates, estimatedEarnings, bondYield, marginWanted, ownerValues, closes, benchmarkAssetId, today })

  // Companies side by side. instruction.md 9.22.
  function compare(assetIds) {
    const ids = [...new Set(assetIds)]
    if (ids.length < COMPARE_MIN || ids.length > COMPARE_MAX) throw httpError(`Choose ${COMPARE_MIN} to ${COMPARE_MAX} different companies`, 400)
    return compareCompanies(ids.map((id) => ownerView(id)))
  }

  return { compare, summary, holdings, assetPosition, purchase, fundChecks, valueStates, ownerView, lookThrough, watchlist, accounts, entryChecks, history, series, periods, years, holdingYear }
}
