// Fiscal years the owner read from a company's report and checked, kept
// with the fetched ones until the source has them. instruction.md 6.
import { REPORT_SOURCE, sameYear } from '../db/repositories/financials.js'
import { cleanReportFigures } from '../shared/report-figures.js'
import { httpError } from '../shared/http.js'

const DATE = /^\d{4}-\d{2}-\d{2}$/

// financials: the repository; companyFigures(): the map market data reads.
export function createReportYears({ financials, companyFigures, requireAsset, today }) {
  // A fiscal year the owner read from the company's report and checked: only
  // a year the source does not have, in the currency of what it has.
  // instruction.md 6.
  function saveReportYear(assetId, input) {
    const asset = requireAsset(assetId)
    if (asset.kind !== 'stock') throw httpError('Only a stock has a company report to read', 400)
    const periodEnd = String(input?.periodEnd ?? '')
    if (!DATE.test(periodEnd) || Number.isNaN(Date.parse(periodEnd))) throw httpError('periodEnd must be a date (YYYY-MM-DD)', 400)
    if (periodEnd > today()) throw httpError('The fiscal year has not ended yet', 400)
    const currency = String(input?.currency ?? '').toUpperCase()
    if (!/^[A-Z]{3}$/.test(currency)) throw httpError('currency must be a three-letter code', 400)
    const figures = cleanReportFigures(input?.figures)
    if (figures.netIncome === undefined || figures.revenue === undefined) throw httpError('A year needs at least its revenue and net income', 400)
    const known = companyFigures().get(assetId)
    if (known && known.currency !== currency) throw httpError(`This company's figures are in ${known.currency}; the year read is in ${currency}`, 409)
    const covered = known?.years.find((year) => !known.reportYears.includes(year.periodEnd) && sameYear(year.periodEnd, periodEnd))
    if (covered) throw httpError(`The market data already has the fiscal year ending ${covered.periodEnd}`, 409)
    financials.saveReportYear(assetId, periodEnd, currency, figures)
    return { periodEnd, currency, figures }
  }

  function removeReportYear(assetId, periodEnd) {
    requireAsset(assetId)
    if (!financials.removeReportYear(assetId, periodEnd)) throw httpError('No year read from a report ends on that day', 404)
  }
  return { saveReportYear, removeReportYear }
}
