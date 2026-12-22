// A fund's own check, in place of the business checklist: its fee, whether
// its price held up while it paid out, and how it did against the benchmark.
// instruction.md 9.17. Pure.
// closes: [[date, close]] oldest first; dividends: [{ exDate, amount }] in
// the fund's currency; benchmark: { closes, dividends, rate(day) } where rate
// turns its currency into the fund's, 'self' when the fund is it, or null.
import { totalReturnIndex } from './benchmark.js'

const DAY = 86_400_000
const YEARS = 5
const time = (date) => Date.parse(`${date}T00:00:00Z`)

export function fundCheck({ closes, dividends = [], benchmark = null, mer = null }) {
  const priced = closes.filter(([, close]) => close > 0)
  const end = priced.at(-1) ?? null
  const first = end && priced.find(([date]) => time(date) >= time(end[0]) - YEARS * 365.25 * DAY)
  const span = end ? (time(end[0]) - time(first[0])) / DAY / 365 : 0
  const paidLately = end ? dividends.filter((event) => event.exDate <= end[0] && time(event.exDate) > time(end[0]) - 365 * DAY).reduce((sum, event) => sum + event.amount, 0) : 0
  const base = { from: first?.[0] ?? null, to: end?.[0] ?? null, mer, payoutRate: end ? paidLately / end[1] : null }
  const unknown = (reason) => ({ passed: null, reason })
  // Less than a year says little of either.
  if (span < 1) return { ...base, payout: unknown('short'), against: unknown('short') }

  const days = [first[0], end[0]]
  const growth = (list, events, rate) => {
    const [start, last] = totalReturnIndex({ days, closes: list, dividends: events.filter((event) => event.exDate > days[0]), rate })
    return start && last ? (last / start) ** (1 / span) - 1 : null
  }
  const paid = dividends.filter((event) => event.exDate > days[0] && event.exDate <= days[1]).reduce((sum, event) => sum + event.amount, 0)
  const fall = first[1] - end[1]
  const payout = paid > 0
    ? { passed: fall <= 0, paid: paid / first[1], priceChange: end[1] / first[1] - 1, undone: fall > 0 ? fall / paid : 0 }
    : unknown('none')

  const own = growth(priced, dividends, () => 1)
  let against = { ...unknown(benchmark === 'self' ? 'self' : 'none'), value: own }
  if (benchmark && benchmark !== 'self') {
    const theirs = growth(benchmark.closes, benchmark.dividends, benchmark.rate)
    against = theirs === null || own === null ? { ...unknown('start'), value: own } : { passed: own >= theirs, value: own, benchmark: theirs }
  }
  return { ...base, payout, against }
}
