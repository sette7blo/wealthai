// Buffett's tests of a business and its price, as the owner's guide puts
// them: a funnel of two stages, the business then its price, each test
// passed, failed or unknown (null) when the figures it needs are missing. A
// stage passes when every test passes, fails when any fails, and is unknown
// otherwise; a test not judged for a bank or insurer is left out of it. The
// owner's tests, not a verdict. instruction.md 9.11. Pure.
// years: businessYears (newest first, income before one-time items);
// now: currentFigures; bondYield: the 10-year Treasury yield, or null;
// sector: the asset's GICS sector; margin: the margin of safety against the
// owner's value, or null.
export const STAGES = [
  ['business', ['returnOnEquity', 'returnOnCapital', 'debt', 'profitable']],
  ['price', ['earningsYield', 'ownerEarningsYield', 'belowValue']]
]

// Return on equity and on invested capital: this much every year shown.
export const RETURN_FLOOR = 0.15
// Debt to equity: below the first, fine; up to the second, fine when
// operating earnings cover interest this many times; above it, too much.
export const DEBT_IDEAL = 0.5
export const DEBT_LIMIT = 1.5
export const COVER = 4

const known = (value) => Number.isFinite(value)
const above = (value, floor) => (known(value) && known(floor) ? value > floor : null)

const average = (values) => values.reduce((sum, value) => sum + value, 0) / values.length

// Every year at the floor or above, given two years or more; the lowest year
// is the figure, with the average.
function everyYear(values) {
  if (values.length < 2) return { passed: null, value: null }
  const lowest = Math.min(...values)
  return { passed: lowest >= RETURN_FLOOR, value: lowest, average: average(values), years: values.length }
}

export function checklist(years, now, bondYield, sector = null, margin = null) {
  // Borrowing is how a bank or insurer works: debt and capital say nothing of it.
  const financial = sector === 'Financials'
  const latest = years[0] ?? null
  const owing = years.some((year) => known(year.equity) && year.equity <= 0)
  const incomes = years.map((year) => year.normalizedIncome ?? year.netIncome).filter(known)
  const returns = years.map((year) => year.returnOnEquity).filter(known)
  const onCapital = years.map((year) => year.returnOnCapital).filter(known)
  const noBond = !known(bondYield)
  // Each test: passed (or null), what it measured, and why it is unknown.
  const yieldTest = (value) => ({ passed: above(value, bondYield), value: known(value) ? value : null, against: noBond ? null : bondYield, reason: noBond ? 'bond' : 'figures' })
  // Without years (TMX's current figures only), today's ratios.
  const debtNow = latest ? latest.debtToEquity : now?.debtToEquity
  const cover = latest?.interestCover ?? null
  const debtTest = () => {
    if (!known(debtNow)) return { passed: null, value: null }
    const measured = { value: debtNow, cover: known(cover) ? cover : null }
    if (debtNow < DEBT_IDEAL) return { passed: true, ...measured }
    if (debtNow > DEBT_LIMIT) return { passed: false, ...measured }
    return { passed: known(cover) ? cover >= COVER : null, ...measured }
  }
  const results = {
    earningsYield: yieldTest(now?.earningsYield),
    ownerEarningsYield: yieldTest(now?.ownerEarningsYield),
    // Owing more than it owns fails; without equity, debt says nothing.
    debt: financial ? { passed: null, reason: 'financial' }
      : latest && known(latest.equity) && latest.equity <= 0 ? { passed: false, value: null, owing: true }
        : debtTest(),
    returnOnEquity: owing ? { passed: false, value: null, owing: true }
      : returns.length >= 2 ? everyYear(returns)
        : !latest && known(now?.returnOnEquity) ? { passed: now.returnOnEquity >= RETURN_FLOOR, value: now.returnOnEquity }
          : { passed: null, value: null },
    // What all the capital earns, debt included: a high return on equity
    // that comes from debt or from buybacks shrinking equity fails here.
    returnOnCapital: financial ? { passed: null, reason: 'financial' } : everyYear(onCapital),
    belowValue: known(margin) ? { passed: margin > 0, value: margin } : { passed: null, value: null, reason: 'value' },
    profitable: incomes.length >= 2 ? { passed: incomes.every((value) => value > 0), value: incomes.filter((value) => value > 0).length, years: incomes.length } : { passed: null, value: null }
  }
  const test = (key) => {
    const { passed, reason, ...measured } = results[key]
    return { key, passed, ...measured, ...(passed === null ? { reason: reason ?? 'figures' } : {}) }
  }
  return {
    stages: STAGES.map(([key, keys]) => {
      const tests = keys.map(test)
      const judged = tests.filter((entry) => entry.reason !== 'financial').map((entry) => entry.passed)
      const passed = judged.includes(false) ? false : judged.every((entry) => entry === true) ? true : null
      return { key, passed, tests }
    })
  }
}

// How far a business gets: 2 through both stages, 1 the business only,
// 0 neither, -1 without a checklist.
export function stagesPassed(list) {
  if (!list) return -1
  const [business, price] = list.stages
  return business.passed !== true ? 0 : price.passed === true ? 2 : 1
}
