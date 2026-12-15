// The owner's view of a company: its figures over the years, what they say
// about the business, and the owner's share of its earnings. Pure; no score
// and no value of Wealthai's own. instruction.md 9.10.
// - Owner earnings (Buffett, 1986): operating cash flow less capital spending.
// - Return on equity: net income over equity; net margin: over revenue;
//   both without one-time items when the year gives that figure;
//   debt to equity: long- and short-term debt over equity. Unknown when
//   equity or revenue is not above zero.
// - Bought back: shares bought less shares issued, from the cash flow.
// - US figures give no share count: it is the market value over the price,
//   and earnings per share the last year's net income over it.
// - Earnings per share leave out one-time items (a gain on debt, a write-off)
//   when the source gives income without them; only Yahoo does.
// - Look-through earnings (1990-91 letters): units held times earnings per
//   share, paid out or not.

const positive = (value) => (Number.isFinite(value) && value > 0 ? value : null)
const ratio = (top, bottom) => (Number.isFinite(top) && Number.isFinite(bottom) && bottom > 0 ? top / bottom : null)

// Newest first. A year with no revenue, net income or equity (Yahoo answers an
// older year for a single series) is left out.
const hasYear = ({ figures: f }) => [f.revenue, f.netIncome, f.equity].some(Number.isFinite)

export function businessYears(years = []) {
  return years.filter(hasYear).sort((a, b) => b.periodEnd.localeCompare(a.periodEnd)).map(({ periodEnd, figures: f }) => {
    const income = f.normalizedIncome ?? f.netIncome
    const debt = (f.longTermDebt ?? 0) + (f.shortTermDebt ?? 0)
    const ownerEarnings = Number.isFinite(f.operatingCashFlow) && Number.isFinite(f.capitalExpenditures) ? f.operatingCashFlow - Math.abs(f.capitalExpenditures) : null
    return {
      periodEnd,
      revenue: f.revenue ?? null,
      netIncome: f.netIncome ?? null,
      normalizedIncome: f.normalizedIncome ?? null,
      equity: f.equity ?? null,
      debt: f.longTermDebt === undefined && f.shortTermDebt === undefined ? null : debt,
      operatingCashFlow: f.operatingCashFlow ?? null,
      capitalExpenditures: f.capitalExpenditures === undefined ? null : Math.abs(f.capitalExpenditures),
      ownerEarnings,
      boughtBack: f.stockIssuedOrBought === undefined ? null : -f.stockIssuedOrBought,
      returnOnEquity: ratio(income, f.equity),
      returnOnAssets: ratio(income, f.totalAssets),
      netMargin: ratio(income, f.revenue),
      debtToEquity: f.longTermDebt === undefined && f.shortTermDebt === undefined ? null : ratio(debt, f.equity)
    }
  })
}

// Per-share figures at a price in the figures' currency.
export function currentFigures({ source, years = [], current = {} }, price) {
  const latest = businessYears(years)[0] ?? null
  const shares = current.shares ?? (current.marketValue && price ? current.marketValue / price : null)
  const earnings = latest?.normalizedIncome ?? latest?.netIncome ?? null
  const eps = current.eps ?? (earnings !== null && shares ? earnings / shares : null)
  const ownerEarningsPerShare = latest?.ownerEarnings !== null && latest && shares ? latest.ownerEarnings / shares : null
  return {
    source,
    shares,
    // An ADR's: its company's shares over this many per receipt.
    sharesPerReceipt: current.sharesPerReceipt ?? null,
    eps,
    epsWithoutOneTimeItems: eps !== null && (current.eps ?? null) === null && latest.normalizedIncome !== null,
    ownerEarningsPerShare,
    priceEarnings: current.priceEarnings ?? (eps && eps > 0 && price ? price / eps : null),
    earningsYield: eps !== null && price ? eps / price : null,
    ownerEarningsYield: ownerEarningsPerShare !== null && price ? ownerEarningsPerShare / price : null,
    returnOnEquity: current.returnOnEquity ?? latest?.returnOnEquity ?? null,
    debtToEquity: current.debtToEquity ?? latest?.debtToEquity ?? null,
    // Not above zero, as for a company owing more than it owns, it means nothing.
    priceToBook: positive(current.priceToBook ?? (latest?.equity > 0 && shares && price ? price / (latest.equity / shares) : null)),
    marketValue: current.marketValue ?? null
  }
}

// How far the price is below the owner's value per share; negative above it.
export function marginOfSafety(estimate, price) {
  return estimate && estimate > 0 && Number.isFinite(price) ? 1 - price / estimate : null
}
