// What Omaha may read, built field by field from the portfolio's own
// answers. Every view is an allow-list: weights, returns, yields, ratios and
// per-share figures always; the owner's amounts (values, costs, units, cash,
// money received or paid) only when `amounts` is true. A field that is not
// named here never leaves the server. Unknown figures stay null.
import { ageInDays } from './web-search.js'

const ratio = (part, whole) => (Number.isFinite(part) && Number.isFinite(whole) && whole !== 0 ? part / whole : null)
const round = (value, places = 4) => (Number.isFinite(value) ? Math.round(value * 10 ** places) / 10 ** places : null)
const money = (value) => (Number.isFinite(value) ? Math.round(value * 100) / 100 : null)

// The business and the owner's own notes on it: nothing here is an amount.
function assetFacts(asset) {
  return {
    symbol: asset.symbol,
    name: asset.name,
    kind: asset.kind,
    currency: asset.currency,
    country: asset.country,
    sector: asset.sector,
    valueEstimatePerShare: asset.valueEstimate,
    valueEstimateDate: asset.valueEstimateDate,
    thesis: asset.thesis,
    watched: asset.watched
  }
}


// What a holding lacks (instruction.md 9.21), as Omaha says it.
const MISSING = { reason: 'reason for owning it', value: 'value estimate', fee: 'yearly fee (MER)', figures: 'recent company figures' }

// missing: Map asset id -> kinds.
export function portfolioView(summary, { amounts, missing = new Map() }) {
  const total = summary.summary.valueBase
  const s = summary.summary
  const view = {
    currency: summary.currency,
    asOf: summary.asOf,
    unrealizedReturn: round(s.unrealizedPct),
    cashShare: round(ratio(s.cashBase, total)),
    // Costs and income since the start, against the money put in.
    feesOfDeposits: round(ratio(s.feesBase, s.depositsBase)),
    incomeOfDeposits: round(ratio(s.dividendsBase + s.incomeBase, s.depositsBase)),
    allocation: Object.fromEntries(Object.entries(summary.allocation).map(([group, rows]) => [group, rows.map((row) => ({ label: row.label, share: round(row.share) }))])),
    // Each company once, funds seen through their listed holdings; null when
    // no fund has holdings saved.
    underlying: summary.underlying ? {
      rows: summary.underlying.rows.slice(0, 25).map((row) => ({ label: row.label, symbol: row.symbol, kind: row.kind, share: round(row.share), directShare: round(row.directShare), through: row.through.map((via) => ({ fund: via.symbol, share: round(via.share) })) })),
      fundsSeenThrough: summary.underlying.coverage.map((fund) => ({ fund: fund.symbol, coveredOfFund: round(fund.covered), holdingsListed: fund.count }))
    } : null,
    holdings: summary.holdings.map((holding) => ({
      ...assetFacts(holding.asset),
      ...(missing.has(holding.asset.id) ? { missing: missing.get(holding.asset.id).map((kind) => MISSING[kind]) } : {}),
      weight: round(holding.weight),
      price: holding.price,
      priceDate: holding.priceDate,
      averagePrice: round(holding.averagePrice),
      unrealizedReturn: round(ratio(holding.unrealizedBase, holding.costBase)),
      dayChange: round(ratio(holding.dayChangeBase, holding.valueBase - holding.dayChangeBase)),
      ...(amounts ? { units: holding.quantity, valueBase: money(holding.valueBase), costBase: money(holding.costBase), unrealizedBase: money(holding.unrealizedBase), realizedBase: money(holding.realizedBase), dividendsBase: money(holding.dividendsBase) } : {})
    })),
    warnings: summary.warnings
  }
  if (amounts) {
    view.totals = Object.fromEntries(Object.entries(s).map(([key, value]) => [key, key.endsWith('Pct') ? round(value) : money(value)]))
    view.cash = summary.cash.map((entry) => ({ account: entry.accountName, currency: entry.currency, amount: money(entry.amount), valueBase: money(entry.valueBase) }))
  }
  return view
}

export function accountsView(accounts, { amounts }) {
  // The accounts in the whole portfolio; one left out is asked about by name.
  return accounts.accounts.filter((account) => !account.archived && account.inTotals !== false).map((account) => ({
    name: account.name,
    kind: account.kind,
    currency: account.currency,
    costMethod: account.costMethod,
    share: round(account.share),
    holdings: account.holdings,
    ...(amounts ? { valueBase: money(account.valueBase), costBase: money(account.costBase), cashBase: money(account.cashBase) } : {})
  }))
}

// One point a month, with the growth of 100 for the portfolio and the
// benchmark; amounts add the value and the money put in.
export function performanceView(history, years, { amounts }) {
  const monthly = []
  history.points.forEach((point, index) => {
    const next = history.points[index + 1]
    if (next && next.date.slice(0, 7) === point.date.slice(0, 7)) return
    monthly.push({
      date: point.date,
      growth: round(point.growth, 2),
      benchmarkGrowth: round(history.benchmark?.growth?.[index], 2),
      ...(amounts ? { valueBase: money(point.value), netDeposits: money(point.netDeposits) } : {})
    })
  })
  return {
    currency: history.currency,
    range: history.range,
    from: history.from,
    to: history.to,
    returns: { timeWeighted: round(history.returns?.timeWeighted), moneyWeighted: round(history.returns?.moneyWeighted), annualised: history.returns?.annualised ?? false },
    benchmark: history.benchmark ? { symbol: history.benchmark.asset.symbol, name: history.benchmark.asset.name, timeWeighted: round(history.benchmark.timeWeighted) } : null,
    years: years ? { benchmark: years.benchmark ? years.benchmark.symbol : null, years: years.years.map((year) => ({ ...year, portfolio: round(year.portfolio), benchmark: round(year.benchmark), difference: round(year.difference) })), since: years.since } : null,
    monthly,
    ...(amounts ? { gainBase: money(history.gain) } : {}),
    warnings: history.warnings
  }
}

// Each year's realized results, income and fees. Without amounts they are
// shares of the portfolio's average value that year.
export function resultsView(periods, history, { amounts }) {
  const average = new Map()
  for (const point of history.points) {
    const year = point.date.slice(0, 4)
    const entry = average.get(year) ?? { sum: 0, count: 0 }
    entry.sum += point.value
    entry.count += 1
    average.set(year, entry)
  }
  const FIELDS = ['realized', 'dividends', 'withheld', 'income', 'tradingFees', 'accountFees', 'fees']
  return {
    currency: periods.currency,
    basis: amounts ? 'amounts in the currency' : "shares of the portfolio's average value that year",
    years: periods.periods.map((period) => {
      const mean = average.get(String(period.period).slice(0, 4))
      const base = mean ? mean.sum / mean.count : null
      return {
        year: period.period,
        ...Object.fromEntries(FIELDS.map((field) => [field, amounts ? money(period[field]) : round(ratio(period[field], base))]))
      }
    }),
    warnings: periods.warnings
  }
}

// The owner's checklist (instruction.md 9.11): the two stages, each with
// its result and its tests' results and figures; nulls left out to keep the
// answer short.
export function checklistView(list) {
  if (!list) return null
  return {
    stages: list.stages.map((stage) => ({
      stage: stage.key,
      passed: stage.passed,
      tests: stage.tests.map(({ key, passed, value, ...rest }) => Object.fromEntries(Object.entries({
        test: key, passed, value: key === 'profitable' ? value : round(value), ...rest, ...(rest.average !== undefined ? { average: round(rest.average) } : {}), ...(rest.cover !== undefined ? { cover: round(rest.cover) } : {}), ...(rest.wanted !== undefined ? { wanted: round(rest.wanted) } : {})
      }).filter(([name, entry]) => name === 'passed' || (entry !== null && entry !== undefined))))
    }))
  }
}

// A fund's fee (percent a year), what it paid against its price, and its
// yearly return against the benchmark's.
function fundCheckView({ from, to, mer, payoutRate, payout, against, benchmark }) {
  const rounded = (test) => Object.fromEntries(Object.entries(test).map(([key, value]) => [key, typeof value === 'number' ? round(value) : value]))
  return { from, to, feePercentAYear: mer, payoutRate: round(payoutRate), payout: rounded(payout), against: rounded(against), benchmark: benchmark?.symbol ?? null }
}

export function ownerView(owner, holding, firstBuy, { amounts }) {
  return {
    ...assetFacts(owner.asset),
    price: owner.price,
    currency: owner.currency,
    marginOfSafety: round(owner.marginOfSafety),
    // Why the owner's value needs checking (null when it does not), and each
    // one they set, kept or removed, with the price that day.
    valueReview: owner.valueReview,
    valueHistory: (owner.valueHistory ?? []).slice(0, 20).map(({ date, action, value, price, currency }) => ({ date, action, valuePerShare: value, price, currency })),
    figures: owner.figures,
    checklist: checklistView(owner.checklist),
    ...(owner.fundCheck ? { fundCheck: fundCheckView(owner.fundCheck) } : {}),
    treasuryYield: round(owner.bondYield?.value),
    position: holding
      ? {
          weight: round(holding.weight),
          averagePrice: round(holding.averagePrice),
          unrealizedReturn: round(ratio(holding.unrealizedBase, holding.costBase)),
          heldSince: firstBuy,
          ...(amounts ? { units: holding.quantity, valueBase: money(holding.valueBase), earningsOwnedBase: money(owner.lookThrough?.earningsBase) } : {})
        }
      : null
  }
}

// Companies side by side: ratios and per-share figures, never an amount.
export function compareView({ years, companies }) {
  const spread = (figure) => figure && { average: round(figure.average), lowest: round(figure.lowest), years: figure.years }
  return {
    years,
    withoutFigures: companies.filter((company) => !company.hasFigures).map((company) => company.symbol),
    companies: companies.map((company) => ({
      symbol: company.symbol,
      name: company.name,
      sector: company.sector,
      country: company.country,
      currency: company.currency,
      fiscalYearEnds: company.periodEnds,
      ...Object.fromEntries(['returnOnEquity', 'returnOnCapital', 'grossMargin', 'netMargin'].map((key) => [key, spread(company[key])])),
      ...Object.fromEntries(['revenueGrowth', 'earningsGrowth', 'retainedEarnings', 'debtToEquity', 'interestCover', 'priceEarnings', 'earningsYield', 'ownerEarningsYield', 'marginOfSafety'].map((key) => [key, round(company[key])])),
      price: company.price,
      valueEstimatePerShare: company.valueEstimate,
      valueReview: company.valueReview,
      checklist: checklistView(company.checklist)
    }))
  }
}

export function lookThroughView(look, { amounts }) {
  return {
    currency: look.currency,
    earningsYield: round(look.earningsYield),
    kept: round(look.kept),
    returnOnEquity: round(look.returnOnEquity),
    debtToEquity: round(look.debtToEquity),
    covered: round(look.covered),
    holdings: look.holdings.map((holding) => ({
      symbol: holding.symbol,
      eps: holding.eps,
      currency: holding.currency,
      shareOfStocks: round(ratio(holding.valueBase, look.valueBase)),
      earningsYield: round(ratio(holding.earningsBase, holding.valueBase)),
      payout: round(ratio(holding.dividendsBase, holding.earningsBase)),
      ...(amounts ? { earningsBase: money(holding.earningsBase), valueBase: money(holding.valueBase), dividendsBase: money(holding.dividendsBase) } : {})
    })),
    ...(amounts ? { earningsBase: money(look.earningsBase), valueBase: money(look.valueBase), dividendsBase: money(look.dividendsBase) } : {})
  }
}

const UPCOMING = 40

export function incomeView(summary, calendar, { amounts }) {
  const total = summary.forwardBase
  return {
    currency: summary.currency,
    asOf: summary.asOf,
    yield: round(summary.yield),
    holdings: summary.holdings.map((holding) => ({
      symbol: holding.symbol,
      name: holding.name,
      currency: holding.currency,
      fund: holding.fund,
      paymentsPerYear: holding.perYear,
      trailingPerUnit: holding.trailingPerUnit,
      yield: round(holding.yield),
      yieldOnCost: round(holding.yieldOnCost),
      shareOfIncome: round(ratio(holding.forwardBase, total)),
      next: holding.next ? { exDate: holding.next.exDate, payDate: holding.next.payDate, perUnit: holding.next.perUnit, estimated: holding.next.estimated, ...(amounts ? { amount: money(holding.next.amount) } : {}) } : null,
      ...(amounts ? { next12MonthsBase: money(holding.forwardBase) } : {})
    })),
    upcoming: calendar.entries.filter((entry) => entry.date >= summary.asOf).slice(0, UPCOMING).map((entry) => ({
      type: entry.type,
      date: entry.date,
      symbol: entry.symbol,
      ...(entry.perUnit !== undefined ? { perUnit: entry.perUnit, currency: entry.currency, estimated: entry.estimated ?? false } : {}),
      ...(entry.watching ? { watching: true } : {}),
      ...(amounts && entry.amountBase !== undefined ? { amountBase: money(entry.amountBase) } : {})
    })),
    ...(amounts ? { next12MonthsBase: money(summary.forwardBase), receivedBase: money(summary.receivedBase) } : {})
  }
}

// The watchlist holds no amounts of the owner's: prices and business ratios.
export function watchlistView(watchlist) {
  return watchlist.rows.map((row) => ({
    ...assetFacts(row.asset),
    held: row.held,
    price: row.price,
    date: row.date,
    marginOfSafety: round(row.marginOfSafety),
    valueReview: row.valueReview,
    earningsYield: round(row.earningsYield),
    returnOnEquity: round(row.returnOnEquity),
    priceEarnings: round(row.priceEarnings, 2),
    dividendYield: round(row.dividendYield),
    nextEarnings: row.nextEarnings,
    nextEarningsEstimated: row.nextEarningsEstimated,
    checklist: checklistView(row.checklist)
  }))
}

const TRADES = 100

// Trades: what, when and at what price; units, amounts and fees only with
// amounts. The fee rate (fee over the trade's value) is a ratio and stays.
export function transactionsView(transactions, { amounts, assetSymbol, accountName }) {
  const perYear = {}
  for (const t of transactions) {
    if (t.type === 'buy' || t.type === 'sell') perYear[t.date.slice(0, 4)] = (perYear[t.date.slice(0, 4)] ?? 0) + 1
  }
  return {
    tradesPerYear: perYear,
    shown: Math.min(transactions.length, TRADES),
    of: transactions.length,
    transactions: transactions.slice(0, TRADES).map((t) => ({
      date: t.date,
      type: t.type,
      symbol: t.assetId === null ? null : assetSymbol(t.assetId),
      account: accountName(t.accountId),
      currency: t.currency,
      ...(t.price ? { price: t.price } : {}),
      ...(t.type === 'buy' || t.type === 'sell' ? { feeRate: round(ratio(t.fee, t.quantity * t.price), 5) } : {}),
      // A note is the owner's free text and may hold an amount.
      ...(amounts ? { units: t.quantity, amount: money(t.amount), fee: money(t.fee), ...(t.note ? { note: t.note } : {}) } : {})
    }))
  }
}

// What web searches found about a company, with how old each is (from the
// source's date, or the day checked without one).
export function findingsView(rows, today) {
  return rows.map((row) => ({ fact: row.fact, source: row.title ? `${row.title} (${row.url})` : row.url, published: row.published, checked: row.checked, ageDays: ageInDays(row, today) }))
}
