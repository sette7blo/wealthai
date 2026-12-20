// The figures of a fiscal year read from a company's report, as the owner
// view keeps them (instruction.md 6): full units in the report's currency,
// signed as the market data's are. Anything else in a proposal is dropped.
export const REPORT_FIELDS = [
  'revenue', 'grossProfit', 'operatingEarnings', 'interestExpense', 'pretaxIncome', 'incomeTax',
  'netIncome', 'normalizedIncome',
  'totalAssets', 'plantAndEquipment', 'equity', 'longTermDebt', 'shortTermDebt', 'leasesDue',
  'operatingCashFlow', 'capitalExpenditures', 'depreciation', 'workingCapitalChange', 'stockIssuedOrBought',
  'dividendsPaid', 'sharesOutstanding'
]

// Known figures only; a blank is unknown, never 0.
export function cleanReportFigures(figures) {
  const out = {}
  for (const field of REPORT_FIELDS) {
    const raw = figures?.[field]
    if (raw === null || raw === undefined || raw === '') continue
    const value = Number(raw)
    if (Number.isFinite(value) && Math.abs(value) < 1e15) out[field] = value
  }
  // Signs the owner view relies on: spending is money out, depreciation and
  // debt are amounts; dividends paid are money out.
  if (out.capitalExpenditures !== undefined) out.capitalExpenditures = -Math.abs(out.capitalExpenditures)
  if (out.dividendsPaid !== undefined) out.dividendsPaid = -Math.abs(out.dividendsPaid)
  for (const field of ['depreciation', 'interestExpense', 'longTermDebt', 'shortTermDebt', 'leasesDue', 'totalAssets', 'plantAndEquipment', 'sharesOutstanding']) {
    if (out[field] !== undefined) out[field] = Math.abs(out[field])
  }
  return out
}
