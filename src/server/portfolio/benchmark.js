// The benchmark: what the same money would have done in one index fund.
// Pure. instruction.md 9.9.
// - Its total return index is the close times the dividends reinvested on
//   their ex-dates (at that day's close), in the reporting currency at each
//   day's rate. Yahoo closes and dividends are both split-adjusted.
// - The mirror starts with the portfolio's value on the first day the
//   benchmark has a price, then each day's money in buys units at that day's
//   index and money out sells them; it never holds fewer than none.
// - A year's return is the index on its last day over the index on the last
//   day before it (the first day, for the first year); the portfolio's is its
//   time-weighted return over the same days. Unknown when the benchmark has
//   no price on the starting day.
import { timeWeighted } from './returns.js'

const EPSILON = 1e-9
const DAY = 86_400_000

// closes: [[date, close]] oldest first; dividends: [{ exDate, amount }].
// Returns one index value (or null before the first close) per day.
export function totalReturnIndex({ days, closes, dividends = [], rate }) {
  const values = []
  let closeIndex = -1
  let dividendIndex = 0
  let factor = 1
  const sorted = [...dividends].sort((a, b) => a.exDate.localeCompare(b.exDate))
  for (const day of days) {
    while (closeIndex + 1 < closes.length && closes[closeIndex + 1][0] <= day) closeIndex += 1
    while (dividendIndex < sorted.length && sorted[dividendIndex].exDate <= day) {
      const event = sorted[dividendIndex]
      // The close on the ex-date, or the last one before it.
      let at = closeIndex
      while (at >= 0 && closes[at][0] > event.exDate) at -= 1
      if (at >= 0 && closes[at][1] > EPSILON) factor *= 1 + event.amount / closes[at][1]
      dividendIndex += 1
    }
    const fx = closeIndex >= 0 ? rate(day) : null
    values.push(closeIndex >= 0 && fx !== null ? closes[closeIndex][1] * factor * fx : null)
  }
  return values
}

// points: the portfolio's days ({ date, value, inflow, outflow }).
export function mirror(points, index) {
  let units = null
  return points.map((point, i) => {
    const price = index[i]
    if (price === null || price <= EPSILON) return null
    if (units === null) units = point.value / price
    else units = Math.max(0, units + (point.inflow - point.outflow) / price)
    return units * price
  })
}

export function indexReturn(index, fromIndex, toIndex) {
  const start = index[fromIndex]
  const end = index[toIndex]
  return start && end ? end / start - 1 : null
}

const daysBetween = (a, b) => (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY

// Each calendar year since the first day: the portfolio's and the
// benchmark's return, and since the start, annualised over a year or more.
export function yearly({ opening, points, index = null, today }) {
  const years = []
  if (!points.length) return { years, since: null }
  const firstYear = Number(points[0].date.slice(0, 4))
  const lastYear = Number(points.at(-1).date.slice(0, 4))
  let before = { value: opening.value, i: -1 }
  for (let year = firstYear; year <= lastYear; year++) {
    const inYear = []
    let lastI = before.i
    for (let i = before.i + 1; i < points.length && points[i].date.slice(0, 4) === String(year); i++) {
      inYear.push(points[i])
      lastI = i
    }
    if (!inYear.length) continue
    const portfolio = timeWeighted({ value: before.value }, inYear)
    // From the same day as the portfolio: the last day before the year, or
    // the first day of all. Unknown when the benchmark has no price then.
    const startI = before.i >= 0 ? before.i : 0
    const benchmark = index ? indexReturn(index, startI, lastI) : null
    years.push({
      year,
      toDate: year === Number(today.slice(0, 4)),
      partial: before.i < 0 && points[0].date > `${year}-01-01`,
      portfolio,
      benchmark,
      difference: portfolio !== null && benchmark !== null ? portfolio - benchmark : null
    })
    before = { value: inYear.at(-1).value, i: lastI }
  }
  const totalPortfolio = timeWeighted(opening, points)
  const benchmarkStart = index ? index.findIndex((value) => value !== null) : -1
  const totalBenchmark = benchmarkStart >= 0 ? indexReturn(index, benchmarkStart, points.length - 1) : null
  const span = daysBetween(points[0].date, points.at(-1).date) / 365
  const annualise = (total) => (total === null ? null : span >= 1 ? (1 + total) ** (1 / span) - 1 : total)
  return {
    years,
    since: {
      from: points[0].date,
      annualised: span >= 1,
      portfolio: annualise(totalPortfolio),
      benchmark: benchmarkStart === 0 ? annualise(totalBenchmark) : null
    }
  }
}
