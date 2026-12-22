// What a yearly letter is written from (instruction.md 9.19): the owner's
// year as Wealthai recorded it, gathered here rather than by the model's
// tools, so the letter always rests on the same facts. Built on the views,
// so nothing leaves that an answer could not say: amounts only when allowed.
import { ownerView, portfolioView, resultsView, transactionsView } from './views.js'

const round = (value, places = 4) => (Number.isFinite(value) ? Math.round(value * 10 ** places) / 10 ** places : null)
const inYear = (from, to) => (entry) => entry.date >= from && entry.date <= to
const FISCAL_YEARS = 5
const YEAR_FIGURES = ['periodEnd', 'revenue', 'netIncome', 'normalizedIncome', 'ownerEarnings', 'boughtBack', 'dividendsPaid', 'returnOnEquity', 'returnOnCapital', 'debtToEquity', 'grossMargin', 'netMargin']

// The year a letter can be written for: this one from 1 December, else the
// one before. Null when the owner had nothing by the end of it.
export function letterYear(today, firstTrade) {
  const year = Number(today.slice(0, 4)) - (today.slice(5, 7) === '12' ? 0 : 1)
  return firstTrade && firstTrade <= `${year}-12-31` ? year : null
}

export function letterSpan(year, today) {
  const end = `${year}-12-31`
  return { from: `${year}-01-01`, to: today < end ? today : end, complete: today > end }
}

// Wealthai's own figures for the year, kept with the letter and shown above it.
export function letterRecord(years, year) {
  const row = years.years.find((entry) => entry.year === year)
  return {
    portfolio: round(row?.portfolio),
    benchmark: round(row?.benchmark),
    difference: round(row?.difference),
    benchmarkSymbol: years.benchmark?.symbol ?? null,
    partial: row?.partial ?? false
  }
}

// What Omaha has to go on, for the owner to see before asking for the letter.
export function letterBasis(readers, { from, to }) {
  const held = readers.holdingYear({ from, to }).holdings.filter((row) => row.heldAtEnd).map((row) => row.asset)
  const brief = ({ id, symbol }) => ({ id, symbol })
  return {
    holdings: held.length,
    withoutReason: held.filter((asset) => !asset.thesis?.trim()).map(brief),
    // Only a business has a value per share to estimate.
    withoutValue: held.filter((asset) => asset.kind === 'stock' && asset.valueEstimate === null).map(brief),
    decisions: readers.decisions().filter(inYear(from, to)).length
  }
}

function business(view) {
  const { figures, position, watched, treasuryYield, ...rest } = view
  return {
    ...rest,
    ...(figures ? { figures: {
      currency: figures.currency,
      fiscalYears: figures.years.slice(0, FISCAL_YEARS).map((year) => Object.fromEntries(YEAR_FIGURES.map((key) => [key, Math.abs(year[key]) < 100 ? round(year[key]) : year[key]]))),
      earningsYieldAtTodaysPrice: round(figures.current?.earningsYield),
      priceEarnings: round(figures.current?.priceEarnings, 1),
      returnOnRetainedEarnings: round(figures.retainedEarnings?.value)
    } } : {}),
    ...(position ? { averagePrice: position.averagePrice, returnSinceBought: position.unrealizedReturn, heldSince: position.heldSince, ...(position.valueBase !== undefined ? { units: position.units, valueBase: position.valueBase } : {}) } : {})
  }
}

// readers: see tools.js, plus holdingYear and decisions. previous: the letter
// on the year before, { year, content }, or null.
export function letterFacts(readers, { year, span, amounts, note, previous }) {
  const { from, to, complete } = span
  const options = { amounts }
  const summary = readers.summary({})
  const holdings = new Map(readers.holdings().map((holding) => [holding.asset.id, holding]))
  const history = readers.history({ range: 'max' })
  const years = readers.years({})
  const record = readers.holdingYear({ from, to })
  const assets = new Map(readers.assets().map((asset) => [asset.id, asset]))
  const accounts = new Map(readers.accountRows().map((row) => [row.id, row.name]))
  const everyTrade = readers.transactions({})
  const trades = everyTrade.filter(inYear(from, to))
  const firstBuy = (id) => everyTrade.filter((t) => t.assetId === id && ['buy', 'transfer_in', 'reward'].includes(t.type)).at(-1)?.date ?? null
  const whole = portfolioView(summary, options)
  const results = resultsView(readers.periods({ group: 'year' }), history, options)

  return {
    year,
    figuresThrough: to,
    yearComplete: complete,
    reportingCurrency: summary.currency,
    amountsShared: amounts,
    returns: {
      note: 'Time-weighted, so money added or taken out does not count. The benchmark has its dividends reinvested. toDate: that year is not over; partial: the portfolio began during it.',
      benchmark: years.benchmark ? { symbol: years.benchmark.symbol, name: years.benchmark.name } : null,
      years: years.years.map((row) => ({ year: row.year, toDate: row.toDate, partial: row.partial, portfolio: round(row.portfolio), benchmark: round(row.benchmark), difference: round(row.difference) })),
      yearlySinceStart: years.since ? { from: years.since.from, annualised: years.since.annualised, portfolio: round(years.since.portfolio), benchmark: round(years.since.benchmark) } : null
    },
    results: { basis: results.basis, year: results.years.find((row) => row.year === String(year)) ?? null },
    // Kept as they are now, not as they were: said so the letter can say it.
    asOfToday: complete ? 'The checklists, reasons, values, prices, returns since bought and the spread by sector and kind are as of today, after the year ended; the weights, price changes and gains under inTheYear are the year\'s own.' : null,
    portfolio: {
      asOf: summary.asOf,
      cashShareAtEnd: round(record.cashShare),
      bySector: whole.allocation.sector ?? null,
      byKind: whole.allocation.kind ?? null,
      seenThroughFunds: whole.underlying?.rows.slice(0, 12) ?? null,
      ...(amounts ? { totals: whole.totals } : {})
    },
    holdings: record.holdings.map((row) => {
      const holding = holdings.get(row.asset.id) ?? null
      return {
        inTheYear: {
          heldAtStart: row.heldAtStart, heldAtEnd: row.heldAtEnd, startWeight: round(row.startWeight), endWeight: round(row.endWeight),
          priceFrom: row.priceFrom, priceChange: round(row.priceChange), gainOfPortfolio: round(row.gainOfPortfolio)
        },
        ...business(ownerView(readers.ownerView(row.asset.id), holding, firstBuy(row.asset.id), options))
      }
    }),
    trades: transactionsView(trades.filter((t) => t.assetId !== null && t.type !== 'dividend'), { ...options, assetSymbol: (id) => assets.get(id)?.symbol ?? null, accountName: (id) => accounts.get(id) ?? null }).transactions,
    tradesEachYear: transactionsView(everyTrade, { ...options, assetSymbol: () => null, accountName: () => null }).tradesPerYear,
    decisions: readers.decisions().filter(inYear(from, to)).map((decision) => {
      const now = readers.ownerView(decision.assetId).price
      return {
        date: decision.date, symbol: assets.get(decision.assetId)?.symbol ?? null, choice: decision.choice === 'buy' ? 'buy it' : 'not now', reason: decision.reason,
        priceThatDay: decision.price, currency: decision.currency, theirValueThatDay: decision.valueEstimate, marginWanted: decision.marginWanted,
        checklistThatDay: decision.checklist?.stages?.map((stage) => ({ stage: stage.key, passed: stage.passed })) ?? null,
        weightThatDay: round(decision.weight), weightAfter: round(decision.weightAfter),
        priceChangeSince: decision.price > 0 && now ? round(now / decision.price - 1) : null,
        boughtFromIt: decision.buys.length > 0,
        ...(amounts ? { units: decision.quantity } : {})
      }
    }),
    ownersNoteOnTheYear: note || null,
    lettersBefore: previous ? { year: previous.year, letter: previous.content } : null,
    warnings: [...new Set([...summary.warnings, ...history.warnings])]
  }
}
