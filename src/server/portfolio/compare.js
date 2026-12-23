// Two to four companies side by side, over the fiscal years all of them
// have. Ratios and per-share figures only, so currencies need no conversion;
// no score and no winner. instruction.md 9.22. Pure.
import { retainedEarnings } from './owner.js'

export const COMPARE_MIN = 2
export const COMPARE_MAX = 4
const HALF_YEAR = 183 * 86_400_000

// The calendar year a fiscal year mostly covers: one that ended in January
// or March 2026 is beside those that ended in December 2025.
export const yearCovered = (periodEnd) => new Date(Date.parse(`${periodEnd}T00:00:00Z`) - HALF_YEAR).getUTCFullYear()

// Average and lowest over the years that have the figure; null without any.
function over(years, key) {
  const values = years.map((year) => year[key]).filter(Number.isFinite)
  return values.length ? { average: values.reduce((sum, value) => sum + value, 0) / values.length, lowest: Math.min(...values), years: values.length } : null
}

// Growth a year from the oldest year to the newest; null when either is not
// above zero, where a rate means nothing.
function growth(years, value) {
  const [last, first] = [years[0], years.at(-1)]
  if (years.length < 2 || !(value(last) > 0) || !(value(first) > 0)) return null
  return (value(last) / value(first)) ** (1 / (years.length - 1)) - 1
}

// views: each company's owner view.
export function compareCompanies(views) {
  // Newest first; a company that changed its year end keeps the later one.
  const dated = views.map((view) => {
    const byYear = new Map()
    for (const year of view.figures?.years ?? []) if (!byYear.has(yearCovered(year.periodEnd))) byYear.set(yearCovered(year.periodEnd), year)
    return byYear
  })
  const having = dated.filter((byYear) => byYear.size)
  const shared = having.length ? [...having[0].keys()].filter((year) => having.every((byYear) => byYear.has(year))).sort((a, b) => b - a) : []
  // An unbroken run back from the newest, so growth and averages cover the same time.
  const gap = shared.findIndex((year, i) => i > 0 && shared[i - 1] - year !== 1)
  const years = gap === -1 ? shared : shared.slice(0, gap)

  return {
    years: [...years].reverse(),
    companies: views.map((view, i) => {
      const { asset, figures } = view
      const mine = dated[i].size ? years.map((year) => dated[i].get(year)) : []
      const now = figures?.current ?? null
      // Borrowing is how a bank or insurer works, and its revenue moves with
      // its investments: debt, invested capital, margins and revenue growth
      // would mislead beside another business.
      const financial = asset.sector === 'Financials'
      const kept = figures && mine.length ? retainedEarnings(mine, { paysNone: figures.retainedEarnings.noDividends }) : null
      return {
        assetId: asset.id, symbol: asset.symbol, name: asset.name, sector: asset.sector, country: asset.country, currency: asset.currency,
        hasFigures: Boolean(figures),
        financial,
        periodEnds: mine.map((year) => year.periodEnd),
        returnOnEquity: over(mine, 'returnOnEquity'),
        returnOnCapital: financial ? null : over(mine, 'returnOnCapital'),
        grossMargin: financial ? null : over(mine, 'grossMargin'),
        netMargin: financial ? null : over(mine, 'netMargin'),
        revenueGrowth: financial ? null : growth(mine, (year) => year.revenue),
        earningsGrowth: growth(mine, (year) => year.normalizedIncome ?? year.netIncome),
        retainedEarnings: kept?.value ?? null,
        debtToEquity: financial ? null : mine[0]?.debtToEquity ?? null,
        interestCover: financial ? null : mine[0]?.interestCover ?? null,
        price: view.price,
        priceEarnings: now?.priceEarnings ?? null,
        earningsYield: now?.earningsYield ?? null,
        ownerEarningsYield: now?.ownerEarningsYield ?? null,
        valueEstimate: view.valueEstimate,
        marginOfSafety: view.marginOfSafety,
        valueReview: view.valueReview,
        checklist: view.checklist
      }
    })
  }
}
