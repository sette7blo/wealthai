// Returns over a range from the daily series (history.js). Pure.
// instruction.md 9.5.
//
// - Time-weighted: daily returns chained, each day's flows taken at its
//   close, so money in or out does not count as performance. A day that
//   starts with nothing is measured from the money put in, or skipped.
// - Money-weighted: the internal rate of return of the opening value, each
//   day's flows and the closing value, as a yearly rate. A range shorter than
//   a year gives the rate over the time money was at work in it (first flow
//   to last), not annualised. A closing value of nothing is not a flow.
import { addDays } from './history.js'

const EPSILON = 1e-9
const DAY = 86_400_000
const YEAR = 365

export function timeWeighted(opening, points) {
  let previous = opening.value
  let growth = 1
  let measured = false
  for (const point of points) {
    if (previous > EPSILON) {
      growth *= (point.value + point.outflow - point.inflow) / previous
      measured = true
    } else if (point.inflow > EPSILON) {
      // The first money in: measured from what it cost.
      growth *= (point.value + point.outflow) / point.inflow
      measured = true
    }
    previous = point.value
  }
  return measured ? growth - 1 : null
}

// The time-weighted growth of 100 at each point's close: the same chain as
// timeWeighted, null until money is in.
export function growthIndex(opening, points) {
  let previous = opening.value
  let growth = 1
  let measured = previous > EPSILON
  return points.map((point) => {
    if (previous > EPSILON) growth *= (point.value + point.outflow - point.inflow) / previous
    else if (point.inflow > EPSILON) growth *= (point.value + point.outflow) / point.inflow
    measured ||= previous > EPSILON || point.inflow > EPSILON
    previous = point.value
    return measured ? growth * 100 : null
  })
}

// Another index (the benchmark's) on the same scale: equal to growth on the
// first day both have a figure, null before.
export function rebase(index, growth) {
  const first = index.findIndex((value, i) => value !== null && value > EPSILON && growth[i] !== null)
  if (first < 0) return index.map(() => null)
  const factor = growth[first] / index[first]
  return index.map((value, i) => i < first || value === null ? null : value * factor)
}

function npv(flows, rate) {
  let value = 0
  let slope = 0
  for (const { years, amount } of flows) {
    const factor = (1 + rate) ** -years
    value += amount * factor
    slope -= years * amount * factor / (1 + rate)
  }
  return { value, slope }
}

// Solves npv(rate) = 0: Newton first, bisection when Newton strays.
export function irr(flows) {
  if (!flows.some((flow) => flow.amount < 0) || !flows.some((flow) => flow.amount > 0)) return null
  let rate = 0.1
  for (let step = 0; step < 50; step += 1) {
    const { value, slope } = npv(flows, rate)
    if (Math.abs(value) < 1e-7) return rate
    if (!slope || !Number.isFinite(slope)) break
    const next = rate - value / slope
    if (!Number.isFinite(next) || next <= -1) break
    if (Math.abs(next - rate) < 1e-12) return next
    rate = next
  }
  let low = -0.999999
  let high = 1e4
  let lowValue = npv(flows, low).value
  if (Math.sign(lowValue) === Math.sign(npv(flows, high).value)) return null
  for (let step = 0; step < 300; step += 1) {
    const middle = (low + high) / 2
    const value = npv(flows, middle).value
    if (Math.abs(value) < 1e-9 || high - low < 1e-12) return middle
    if (Math.sign(value) === Math.sign(lowValue)) {
      low = middle
      lowValue = value
    } else high = middle
  }
  return (low + high) / 2
}

// opening: the value the day before `from`; points: { date, value, inflow, outflow }.
export function moneyWeighted(from, opening, points) {
  if (!points.length) return { rate: null, annualised: false }
  const start = Date.parse(`${addDays(from, -1)}T00:00:00Z`)
  const years = (date) => (Date.parse(`${date}T00:00:00Z`) - start) / DAY / YEAR
  const flows = []
  if (opening.value > EPSILON) flows.push({ years: 0, amount: -opening.value })
  for (const point of points) {
    const net = point.outflow - point.inflow
    if (Math.abs(net) > EPSILON) flows.push({ years: years(point.date), amount: net })
  }
  const last = points.at(-1)
  if (last.value > EPSILON) flows.push({ years: years(last.date), amount: last.value })
  const rate = irr(flows)
  const span = flows.length ? flows.at(-1).years - flows[0].years : 0
  if (rate === null) return { rate: null, annualised: false }
  return span >= 1 ? { rate, annualised: true } : { rate: (1 + rate) ** span - 1, annualised: false }
}

export function rangeReturns(from, opening, points) {
  const money = moneyWeighted(from, opening, points)
  return { timeWeighted: timeWeighted(opening, points), moneyWeighted: money.rate, annualised: money.annualised }
}
