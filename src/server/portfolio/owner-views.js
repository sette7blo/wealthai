// The owner's view and look-through earnings, over the portfolio's holdings
// and the company figures from market data. instruction.md 9.10.
import { httpError } from '../shared/http.js'
import { checklist, stagesPassed } from './checklist.js'
import { markValueTest, valueReview } from './value-review.js'
import { fundCheck } from './fund-check.js'
import { businessYears, currentFigures, marginOfSafety, marginRange, retainedEarnings, withLeases } from './owner.js'

export function createOwnerViews({ compute, assetRows, toAsset, quotes, fxTable, companyFigures: allFigures, dividendEvents = () => new Map(), earningsDates = () => new Map(), estimatedEarnings = () => new Set(), bondYield = () => null, marginWanted = () => undefined, ownerValues = () => [], closes = () => new Map(), benchmarkAssetId = () => null, today = () => new Date().toISOString().slice(0, 10) }) {
  // Each company's figures, lease payments kept only for IFRS reporters.
  function companyFigures() {
    const countries = new Map(assetRows().map(toAsset).map((asset) => [asset.id, asset.country]))
    return new Map([...allFigures()].map(([id, figures]) => [id, withLeases(figures, countries.get(id))]))
  }

  // Why the owner's value needs checking, if it does.
  const reviewOf = (asset, figures, earnings, estimated) => (asset.valueEstimate === null ? null : valueReview({
    valuedOn: asset.valueConfirmedDate ?? asset.valueEstimateDate,
    results: (earnings.get(asset.id) ?? []).filter((date) => !estimated.has(`${asset.id}:${date}`)),
    years: (figures?.years ?? []).map((year) => year.periodEnd),
    today: today()
  }))

  // Each asset's price beside the owner's value, and why the value needs
  // checking; figuresTo: the end of its last fiscal year known;
  // results: the days of its results, estimated ones left out.
  function valueStates() {
    const [figures, earnings, estimated, prices] = [allFigures(), earningsDates(), estimatedEarnings(), quotes()]
    return assetRows().map(toAsset).map((asset) => ({
      asset,
      price: prices.get(asset.id)?.price ?? null,
      review: reviewOf(asset, figures.get(asset.id), earnings, estimated),
      figuresTo: (figures.get(asset.id)?.years ?? []).map((year) => year.periodEnd).sort().at(-1) ?? null,
      results: (earnings.get(asset.id) ?? []).filter((date) => !estimated.has(`${asset.id}:${date}`))
    }))
  }

  // A fund's own check, or null for anything else. instruction.md 9.17.
  function fundView(asset, known = null) {
    if (asset.kind !== 'etf' && asset.kind !== 'fund') return null
    const allCloses = known ?? closes(today())
    const fx = fxTable()
    const events = dividendEvents()
    const day = today()
    // Dividends in the asset's currency, paid so far.
    const paid = (of) => (events.get(of.id) ?? []).filter((event) => event.exDate <= day)
      .map((event) => ({ exDate: event.exDate, amount: event.currency === of.currency ? event.amount : fx.convert(event.amount, event.currency, of.currency, event.exDate) }))
      .filter((event) => event.amount !== null)
    const id = benchmarkAssetId()
    const chosen = id === null ? null : assetRows().map(toAsset).find((row) => row.id === id) ?? null
    const benchmark = !chosen ? null : chosen.id === asset.id ? 'self'
      : { closes: allCloses.get(chosen.id) ?? [], dividends: paid(chosen), rate: (date) => fx.rate(chosen.currency, asset.currency, date) }
    return { ...fundCheck({ closes: allCloses.get(asset.id) ?? [], dividends: paid(asset), benchmark, mer: asset.mer }), benchmark: chosen && { symbol: chosen.symbol, name: chosen.name } }
  }

  // The checks of the funds asked for, by asset id.
  function fundChecks(ids) {
    const wanted = new Set(ids)
    const allCloses = closes(today())
    return new Map(assetRows().map(toAsset).filter((asset) => wanted.has(asset.id)).map((asset) => [asset.id, fundView(asset, allCloses)]).filter(([, check]) => check))
  }

  // A held stock's per-share figures, at today's price in the figures'
  // currency, and the owner's share of its earnings. instruction.md 9.10.
  function shareOfEarnings(holding, figures, fx, currency) {
    const price = holding.price === null ? null : fx.convert(holding.price, holding.asset.currency, figures.currency)
    const now = currentFigures(figures, price)
    const earnings = now.eps === null ? null : holding.quantity * now.eps
    return { now, price, earnings, earningsBase: earnings === null ? null : fx.convert(earnings, figures.currency, currency) }
  }

  function ownerView(assetId) {
    const asset = assetRows().map(toAsset).find((row) => row.id === assetId)
    if (!asset) throw httpError('Asset not found', 404)
    const result = compute()
    const figures = companyFigures().get(assetId) ?? null
    const holding = result.holdings.find((entry) => entry.asset.id === assetId) ?? null
    const price = holding?.price ?? quotes().get(assetId)?.price ?? null
    const fx = fxTable()
    const share = figures ? shareOfEarnings(holding ?? { asset, quantity: 0, price }, figures, fx, result.currency) : null
    const years = figures ? businessYears(figures.years) : []
    // No dividend in any year's figures nor on record: it paid none.
    const paysNone = years.length > 0 && years.every((year) => year.dividendsPaid === null) && !(dividendEvents().get(assetId) ?? []).length
    const review = reviewOf(asset, figures, earningsDates(), estimatedEarnings())
    return {
      currency: result.currency,
      asset,
      price,
      bondYield: bondYield(),
      checklist: figures ? markValueTest(checklist(years, share.now, bondYield()?.value ?? null, asset.sector, marginOfSafety(asset.valueEstimate, price), marginWanted()), review) : null,
      figures: figures && {
        source: figures.source,
        currentSource: figures.currentSource ?? figures.source,
        currency: figures.currency,
        // Fiscal years the owner read from the company's report.
        reportYears: figures.reportYears ?? [],
        price: share.price,
        years,
        current: share.now,
        // Figures over the years, never tested (instruction.md 9.10).
        retainedEarnings: retainedEarnings(years, { paysNone }),
        margins: marginRange(years)
      },
      valueEstimate: asset.valueEstimate,
      valueEstimateDate: asset.valueEstimateDate,
      marginOfSafety: marginOfSafety(asset.valueEstimate, price),
      fundCheck: fundView(asset),
      valueReview: review,
      valueHistory: ownerValues(assetId),
      thesis: asset.thesis,
      lookThrough: holding && share ? { units: holding.quantity, earnings: share.earnings, earningsBase: share.earningsBase } : null
    }
  }

  // The last 12 months of dividends on the units held, in the base currency.
  function dividendsPaid(holding, events, fx, currency, yearAgo, day) {
    const paid = (events.get(holding.asset.id) ?? []).filter((event) => event.exDate > yearAgo && event.exDate <= day)
    const converted = paid.map((event) => fx.convert(event.amount * holding.quantity, event.currency, currency))
    return converted.includes(null) ? null : converted.reduce((sum, value) => sum + value, 0)
  }

  // The stocks held seen as one business, Buffett's look-through view: the
  // owner's share of their earnings, paid out or not, what that is on their
  // value, the part the companies keep, and their return on equity and debt
  // weighted by value. Only the stocks with known earnings count.
  function lookThrough({ accountId = null } = {}) {
    const result = compute({ accountId })
    const all = companyFigures()
    const events = dividendEvents()
    const fx = fxTable()
    const day = today()
    const yearAgo = new Date(Date.parse(`${day}T00:00:00Z`) - 365 * 86_400_000).toISOString().slice(0, 10)
    const rows = []
    // Held but not counted: funds (their own holdings are a fund's matter) and
    // stocks without figures, named so the total can be read for what it is.
    const uncounted = []
    let stockValue = 0
    const weighted = { returnOnEquity: [0, 0], debtToEquity: [0, 0] }
    for (const holding of result.holdings) {
      const left = { assetId: holding.asset.id, symbol: holding.asset.symbol, valueBase: holding.valueBase ?? 0 }
      if (holding.asset.kind === 'etf' || holding.asset.kind === 'fund') { uncounted.push({ ...left, reason: 'fund' }); continue }
      if (holding.asset.kind !== 'stock') continue
      stockValue += holding.valueBase ?? 0
      const figures = all.get(holding.asset.id)
      const share = figures ? shareOfEarnings(holding, figures, fx, result.currency) : null
      if (!share || share.earningsBase === null) { uncounted.push({ ...left, reason: 'noFigures' }); continue }
      const valueBase = holding.valueBase ?? 0
      for (const key of Object.keys(weighted)) {
        if (share.now[key] === null || !Number.isFinite(share.now[key])) continue
        weighted[key][0] += share.now[key] * valueBase
        weighted[key][1] += valueBase
      }
      rows.push({ assetId: holding.asset.id, symbol: holding.asset.symbol, eps: share.now.eps, currency: figures.currency, earnings: share.earnings, earningsBase: share.earningsBase, valueBase, earningsYield: valueBase > 0 ? share.earningsBase / valueBase : null, dividendsBase: dividendsPaid(holding, events, fx, result.currency, yearAgo, day) })
    }
    rows.sort((a, b) => b.earningsBase - a.earningsBase)
    const sum = (key) => rows.reduce((total, row) => total + (row[key] ?? 0), 0)
    const earningsBase = sum('earningsBase')
    const valueBase = sum('valueBase')
    const dividendsBase = rows.some((row) => row.dividendsBase === null) ? null : sum('dividendsBase')
    const average = ([total, weight]) => weight > 0 ? total / weight : null
    return {
      currency: result.currency,
      earningsBase,
      valueBase,
      earningsYield: valueBase > 0 ? earningsBase / valueBase : null,
      dividendsBase,
      // The part of the earnings the companies keep and reinvest.
      kept: dividendsBase !== null && earningsBase > 0 ? Math.max(0, 1 - dividendsBase / earningsBase) : null,
      returnOnEquity: average(weighted.returnOnEquity),
      debtToEquity: average(weighted.debtToEquity),
      // The share of the stocks' value whose earnings are known.
      covered: stockValue > 0 ? valueBase / stockValue : null,
      holdings: rows,
      uncounted: uncounted.sort((a, b) => b.valueBase - a.valueBase)
    }
  }

  // The businesses you would like to own, with what each earns for its
  // price and, when set, your value for them. instruction.md 9.11.
  function watchlist() {
    const result = compute()
    const held = new Map(result.holdings.map((holding) => [holding.asset.id, holding.quantity]))
    const all = companyFigures()
    const events = dividendEvents()
    const earnings = earningsDates()
    const estimated = estimatedEarnings()
    const prices = quotes()
    const fx = fxTable()
    const bond = bondYield()
    const wanted = marginWanted()
    const day = today()
    const yearAgo = new Date(Date.parse(`${day}T00:00:00Z`) - 365 * 86_400_000).toISOString().slice(0, 10)
    const rows = assetRows().map(toAsset).filter((asset) => asset.watched).map((asset) => {
      const quote = prices.get(asset.id) ?? null
      const price = quote?.price ?? null
      const figures = all.get(asset.id) ?? null
      const now = figures ? currentFigures(figures, price === null ? null : fx.convert(price, asset.currency, figures.currency)) : null
      // The last 12 months of dividends per unit, in the asset's currency.
      const paid = (events.get(asset.id) ?? []).filter((event) => event.exDate > yearAgo && event.exDate <= day)
      const converted = paid.map((event) => fx.convert(event.amount, event.currency, asset.currency))
      const perUnit = converted.includes(null) ? null : converted.reduce((sum, value) => sum + value, 0)
      const nextEarnings = (earnings.get(asset.id) ?? []).filter((date) => date >= day).sort()[0] ?? null
      const review = reviewOf(asset, figures, earnings, estimated)
      return {
        asset,
        held: (held.get(asset.id) ?? 0) > 0,
        price,
        date: quote?.date ?? null,
        dayChange: price !== null && quote?.previous ? price / quote.previous - 1 : null,
        valueEstimate: asset.valueEstimate,
        marginOfSafety: marginOfSafety(asset.valueEstimate, price),
        valueReview: review,
        earningsYield: now?.earningsYield ?? null,
        returnOnEquity: now?.returnOnEquity ?? null,
        priceEarnings: now?.priceEarnings ?? null,
        dividendYield: paid.length && perUnit !== null && price ? perUnit / price : null,
        nextEarnings,
        // Estimated by Nasdaq's data vendor from past dates, not set by the company.
        nextEarningsEstimated: nextEarnings !== null && estimated.has(`${asset.id}:${nextEarnings}`),
        checklist: figures ? markValueTest(checklist(businessYears(figures.years), now, bond?.value ?? null, asset.sector, marginOfSafety(asset.valueEstimate, price), wanted), review) : null
      }
    })
    // Furthest through the funnel first (both stages, the business only,
    // neither), then what the business earns for its price (a loss after
    // every profit); without company figures (funds, coins), by symbol, last.
    rows.sort((a, b) => stagesPassed(b.checklist) - stagesPassed(a.checklist) ||
      (b.earningsYield ?? -Infinity) - (a.earningsYield ?? -Infinity) || a.asset.symbol.localeCompare(b.asset.symbol))
    return { rows, bondYield: bond }
  }

  return { ownerView, lookThrough, watchlist, fundChecks, valueStates }
}
