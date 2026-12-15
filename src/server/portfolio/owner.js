// The owner's view of a company: its figures over the years, what they say
// about the business, and the owner's share of its earnings. Pure; no score
// and no value of Wealthai's own. instruction.md 9.10.
// - Owner earnings (Buffett, 1986, as the owner's guide writes it): income
//   before one-time items, plus depreciation and amortization, less the
//   capital spending needed to maintain the business, plus or minus the
//   change in working capital (cash freed added, cash tied up taken off).
//   Starting from income, stock-based pay stays a cost. Under IFRS 16 rent
//   is depreciation of leased assets (added back) and lease principal paid
//   under financing (never capital spending), so it would drop out: for an
//   IFRS reporter the lease principal paid is taken off too, estimated as
//   the principal due within a year at the year's start (see withLeases).
//   Unknown without depreciation or the change in working capital. Maintenance spending is
//   estimated as Greenwald does:
//   plant and equipment per dollar of sales, averaged over the years, times
//   the year's growth in sales is spending to grow; the rest maintains it,
//   never less than depreciation (or all capital spending, if less). A
//   company without plant figures counts all capital spending.
// - Return on equity: net income over equity; net margin: over revenue;
//   both without one-time items when the year gives that figure;
//   debt to equity: long- and short-term debt over equity. Unknown when
//   equity or revenue is not above zero.
// - Return on invested capital (the guide's check on a return on equity
//   built on debt or on buybacks): operating earnings (EBIT) less tax at the
//   year's rate, over debt plus equity. Interest cover: operating earnings
//   over interest. Gross margin: gross profit over revenue.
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

// Capital spending to maintain the business in a year, or null when unknown.
// `perSales` is plant and equipment per dollar of sales over the years; a
// company with none counts all capital spending every year. One with them is
// estimated every year or not at all, so a column never mixes the two: the
// oldest year shown (no year before) and a year without depreciation (no
// floor, as Power Corporation's recent years) are unknown.
export function maintenanceSpending(f, before, perSales) {
  if (!Number.isFinite(f.capitalExpenditures)) return null
  const spent = Math.abs(f.capitalExpenditures)
  if (perSales === null) return spent
  if (!Number.isFinite(f.depreciation) || !Number.isFinite(f.revenue) || !Number.isFinite(before?.revenue)) return null
  const growth = Math.max(0, perSales * (f.revenue - before.revenue))
  return Math.min(spent, Math.max(spent - growth, Math.abs(f.depreciation)))
}

// The tax rate is the year's own; a loss before tax pays none.
function returnOnCapital(f) {
  if (!Number.isFinite(f.operatingEarnings) || !Number.isFinite(f.equity)) return null
  const capital = f.equity + (f.longTermDebt ?? 0) + (f.shortTermDebt ?? 0)
  if (!(capital > 0)) return null
  const rate = Number.isFinite(f.pretaxIncome) && f.pretaxIncome > 0 && Number.isFinite(f.incomeTax)
    ? Math.min(Math.max(f.incomeTax / f.pretaxIncome, 0), 1)
    : f.operatingEarnings <= 0 || (Number.isFinite(f.pretaxIncome) && f.pretaxIncome <= 0) ? 0 : null
  return rate === null ? null : f.operatingEarnings * (1 - rate) / capital
}

const plantPerSales = (years) => {
  const ratios = years.map(({ figures: f }) => ratio(f.plantAndEquipment, f.revenue)).filter((value) => value !== null)
  return ratios.length ? ratios.reduce((a, b) => a + b, 0) / ratios.length : null
}

export function businessYears(years = []) {
  const sorted = years.filter(hasYear).sort((a, b) => b.periodEnd.localeCompare(a.periodEnd))
  const perSales = plantPerSales(sorted)
  return sorted.map(({ periodEnd, figures: f }, index) => {
    const income = f.normalizedIncome ?? f.netIncome
    const debt = (f.longTermDebt ?? 0) + (f.shortTermDebt ?? 0)
    const maintenance = maintenanceSpending(f, sorted[index + 1]?.figures, perSales)
    const leases = leasePayments(f, sorted[index + 1]?.figures)
    const ownerEarnings = Number.isFinite(income) && Number.isFinite(f.depreciation) && Number.isFinite(f.workingCapitalChange) && maintenance !== null
      ? income + Math.abs(f.depreciation) - maintenance + f.workingCapitalChange - (leases ?? 0)
      : null
    return {
      periodEnd,
      revenue: f.revenue ?? null,
      netIncome: f.netIncome ?? null,
      normalizedIncome: f.normalizedIncome ?? null,
      equity: f.equity ?? null,
      debt: f.longTermDebt === undefined && f.shortTermDebt === undefined ? null : debt,
      operatingCashFlow: f.operatingCashFlow ?? null,
      capitalExpenditures: f.capitalExpenditures === undefined ? null : Math.abs(f.capitalExpenditures),
      maintenanceSpending: maintenance,
      depreciation: Number.isFinite(f.depreciation) ? Math.abs(f.depreciation) : null,
      workingCapitalChange: f.workingCapitalChange ?? null,
      leasePayments: leases,
      ownerEarnings,
      boughtBack: f.stockIssuedOrBought === undefined ? null : -f.stockIssuedOrBought,
      returnOnEquity: ratio(income, f.equity),
      returnOnCapital: returnOnCapital(f),
      interestCover: Number.isFinite(f.operatingEarnings) && Number.isFinite(f.interestExpense) && f.interestExpense !== 0 ? f.operatingEarnings / Math.abs(f.interestExpense) : null,
      grossMargin: ratio(f.grossProfit, f.revenue),
      netMargin: ratio(income, f.revenue),
      debtToEquity: f.longTermDebt === undefined && f.shortTermDebt === undefined ? null : ratio(debt, f.equity)
    }
  })
}

// Lease principal paid in a year, estimated: the principal due within a year
// at its start (the year before's), else at its end. Null without either.
function leasePayments(f, before) {
  const due = Number.isFinite(before?.leasesDue) ? before.leasesDue : f.leasesDue
  return Number.isFinite(due) ? Math.abs(due) : null
}

// The figures with lease payments kept only for an IFRS reporter, taken as
// a company outside the United States: under US GAAP rent is already a cost
// in income. A Canadian company reporting under US GAAP has its rent taken
// off twice, the cautious side. Unknown country: none taken off.
export function withLeases(figures, country) {
  if (!figures || (country && country !== 'United States')) return figures
  return { ...figures, years: figures.years.map(({ figures: { leasesDue, ...rest }, ...year }) => ({ ...year, figures: rest })) }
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
