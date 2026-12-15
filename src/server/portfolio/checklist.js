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
  const revenues = years.map((year) => year.revenue).filter(known)
  const bought = years.map((year) => year.boughtBack).filter(known)
  const results = {
    earningsYield: above(now?.earningsYield, bondYield),
    ownerEarningsYield: above(now?.ownerEarningsYield, bondYield),
    // Owing more than it owns fails; without equity, debt says nothing.
    // Without years (TMX's current figures only), today's ratios.
    lowDebt: financial ? null : !latest ? (known(now?.debtToEquity) ? now.debtToEquity < 1 : null)
      : known(latest.equity) && latest.equity <= 0 ? false : known(latest.debtToEquity) ? latest.debtToEquity < 1 : null,
    returnOnEquity: owing ? false : returns.length >= 2 ? average(returns) >= 0.15
      : !latest && known(now?.returnOnEquity) ? now.returnOnEquity >= 0.15 : null,
    // What the whole business earns, however it is financed: a high return on
    // equity on a thin layer of it fails here.
    returnOnAssets: financial || onAssets.length < 2 ? null : average(onAssets) >= 0.07,
    profitable: incomes.length >= 2 ? incomes.every((value) => value > 0) : null,
    // Newest first: the last year's revenue over the first year's.
    revenueGrowing: revenues.length >= 2 ? revenues[0] > revenues.at(-1) : null,
    buyback: bought.length ? bought.reduce((sum, value) => sum + value, 0) > 0 : null
  }
  const tests = CHECKLIST.map((key) => ({ key, passed: results[key] }))
  return { passed: tests.filter((test) => test.passed === true).length, tests }
}
