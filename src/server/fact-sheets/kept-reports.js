// The company reports the owner keeps for Omaha to look things up in: only
// their text, page by page. Keeping one sends nothing anywhere; a question to
// Omaha sends the few passages that match it. instruction.md 9.18.
import { createReportRepository } from '../db/repositories/reports.js'
import { isoDate, text as cleanText } from '../shared/fields.js'
import { httpError } from '../shared/http.js'
import { readReportPages } from './report-reader.js'
import { searchReports } from './report-search.js'

export const MAX_REPORTS = 12
const TITLE_MAX = 120

export function createKeptReports(db, { getAsset, today }) {
  const repository = createReportRepository(db)
  const out = (row) => ({ id: Number(row.id), periodEnd: row.period_end, title: row.title, pages: Number(row.pages), characters: Number(row.characters), added: row.added })

  const list = (assetId) => repository.list(assetId).map(out)

  function keep(assetId, { file, title, periodEnd }) {
    const asset = getAsset(assetId)
    if (asset.kind !== 'stock') throw httpError('Only a stock has company reports to keep', 400)
    const clean = { title: cleanText(title, 'title', { max: TITLE_MAX, required: true }), periodEnd: isoDate(periodEnd, 'periodEnd') }
    if (clean.periodEnd > today()) throw httpError('periodEnd must be a fiscal year that has ended', 400)
    const kept = list(assetId)
    const replaces = kept.some((report) => report.periodEnd === clean.periodEnd && report.title.toLowerCase() === clean.title.toLowerCase())
    if (!replaces && kept.length >= MAX_REPORTS) throw httpError(`At most ${MAX_REPORTS} reports are kept for a company; delete one first`, 409)
    const pages = readReportPages(file)
    const report = out(repository.save(assetId, { ...clean, added: today(), pages }))
    // The first word of its name: "Transat" of "Transat A.T. Inc.".
    const name = asset.name.toLowerCase().match(/[\p{L}\p{N}]{3,}/u)?.[0]
    return { report, namesCompany: !name || pages.some((page) => page.toLowerCase().includes(name)) }
  }

  function remove(assetId, id) {
    if (!repository.remove(assetId, id)) throw httpError('Report not found', 404)
  }

  // The passages that match, of every report or one fiscal year's.
  function search(assetId, query, { year = null } = {}) {
    const reports = list(assetId).filter((report) => !year || report.periodEnd.startsWith(String(year)))
    return searchReports(reports.map((report) => ({ ...report, pages: repository.pages(report.id) })), query)
      .map(({ report, page, section, text }) => ({ report: report.title, fiscalYearEnd: report.periodEnd, page, section, text }))
  }

  return { list, keep, remove, search }
}
