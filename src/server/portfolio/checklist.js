// Eight of Buffett's tests of a business and its price, each passed, failed
// or unknown (null) when the figures it needs are missing. A count of tests
// passed, not a verdict: the owner reads which ones and decides.
// instruction.md 9.11. Pure.
// years: businessYears (newest first, income before one-time items);
// now: currentFigures; bondYield: the 10-year Treasury yield, or null;
// sector: the asset's GICS sector.
export const CHECKLIST = ['earningsYield', 'ownerEarningsYield', 'lowDebt', 'returnOnEquity', 'returnOnAssets', 'profitable', 'revenueGrowing', 'buyback']

const known = (value) => Number.isFinite(value)
const above = (value, floor) => (known(value) && known(floor) ? value > floor : null)

const average = (values) => values.reduce((sum, value) => sum + value, 0) / values.length

export function checklist(years, now, bondYield, sector = null) {
  // Borrowing is how a bank or insurer works: debt and assets say nothing of it.
  const financial = sector === 'Financials'
  const latest = years[0] ?? null
  const owing = years.some((year) => known(year.equity) && year.equity <= 0)
  const incomes = years.map((year) => year.normalizedIncome ?? year.netIncome).filter(known)
  const returns = years.map((year) => year.returnOnEquity).filter(known)
  const onAssets = years.map((year) => year.returnOnAssets).filter(known)
  const withRevenue = years.filter((year) => known(year.revenue))
  const bought = years.map((year) => year.boughtBack).filter(known)
  const noBond = !known(bondYield)
  // Each test: passed (or null), what it measured, and why it is unknown.
  const yieldTest = (value) => ({ passed: above(value, bondYield), value: known(value) ? value : null, against: noBond ? null : bondYield, reason: noBond ? 'bond' : 'figures' })
  const debtNow = latest ? latest.debtToEquity : now?.debtToEquity
  const roeAverage = returns.length >= 2 ? average(returns) : !latest && known(now?.returnOnEquity) ? now.returnOnEquity : null
  const results = {
    earningsYield: yieldTest(now?.earningsYield),
    ownerEarningsYield: yieldTest(now?.ownerEarningsYield),
    // Owing more than it owns fails; without equity, debt says nothing.
    // Without years (TMX's current figures only), today's ratios.
    lowDebt: financial ? { passed: null, reason: 'financial' }
      : latest && known(latest.equity) && latest.equity <= 0 ? { passed: false, value: null, owing: true }
        : { passed: known(debtNow) ? debtNow < 1 : null, value: known(debtNow) ? debtNow : null },
    returnOnEquity: owing ? { passed: false, value: null, owing: true }
      : { passed: known(roeAverage) ? roeAverage >= 0.15 : null, value: roeAverage, years: returns.length >= 2 ? returns.length : null },
    // What the whole business earns, however it is financed: a high return on
    // equity on a thin layer of it fails here.
    returnOnAssets: financial ? { passed: null, reason: 'financial' }
      : onAssets.length < 2 ? { passed: null, value: null }
        : { passed: average(onAssets) >= 0.07, value: average(onAssets), years: onAssets.length },
    profitable: incomes.length >= 2 ? { passed: incomes.every((value) => value > 0), value: incomes.filter((value) => value > 0).length, years: incomes.length } : { passed: null, value: null },
    // Newest first: the last year's revenue over the first year's.
    revenueGrowing: withRevenue.length >= 2 && withRevenue.at(-1).revenue > 0
      ? { passed: withRevenue[0].revenue > withRevenue.at(-1).revenue, value: withRevenue[0].revenue / withRevenue.at(-1).revenue - 1, since: withRevenue.at(-1).periodEnd.slice(0, 4) }
      : { passed: withRevenue.length >= 2 ? withRevenue[0].revenue > withRevenue.at(-1).revenue : null, value: null },
    buyback: bought.length ? { passed: bought.reduce((sum, value) => sum + value, 0) > 0, value: bought.reduce((sum, value) => sum + value, 0), years: bought.length } : { passed: null, value: null }
  }
  const tests = CHECKLIST.map((key) => {
    const { passed, reason, ...measured } = results[key]
    return { key, passed, ...measured, ...(passed === null ? { reason: reason ?? 'figures' } : {}) }
  })
  return { passed: tests.filter((test) => test.passed === true).length, tests }
}
