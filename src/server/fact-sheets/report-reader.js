// A company's annual report read for a fiscal year the market data does not
// have yet: the owner uploads it, the server keeps only the text of its
// financial statements, and Omaha proposes the year's figures. Only
// that text and the company's name are sent; nothing is saved here.
// instruction.md 9.10.
import { pdfPages } from './pdf-text.js'
import { documentText } from './document-text.js'
import { REPORT_PROMPT } from './report-prompt.js'
import { cleanReportFigures } from '../shared/report-figures.js'
import { httpError } from '../shared/http.js'

export const MAX_REPORT_BYTES = 25 * 1024 * 1024
const MAX_PAGES = 600
const MAX_TEXT = 3_000_000
const MAX_INFLATED = 256 * 1024 * 1024
const MAX_PROMPT_TEXT = 120_000
const UNITS = new Set([1, 1000, 1_000_000, 1_000_000_000])
const MONTH_MS = 31 * 86_400_000

// A page that opens one of the primary statements (not the notes about them).
const STATEMENT = /^(consolidated )?(statements? of (income|earnings|operations|loss|comprehensive (income|loss)|financial position|cash flows?)|balance sheets?)\b/im
const NOTES = /notes to (the )?(consolidated )?financial statements/i

// The statement pages and the page after each (a statement may run on),
// in order; null when fewer than two statements open a page, as in a short
// release, which is read whole.
export function statementPages(pages) {
  const picked = new Set()
  let headings = 0
  pages.forEach((page, index) => {
    const head = page.slice(0, 600)
    if (STATEMENT.test(head) && !NOTES.test(head) && /\d/.test(page)) {
      headings += 1
      picked.add(index)
      if (index + 1 < pages.length) picked.add(index + 1)
    }
  })
  if (headings < 2) return null
  return [...picked].sort((a, b) => a - b).map((index) => `[Page ${index + 1}]\n${pages[index]}`).join('\n\n')
}

const isPdf = (file) => file.subarray(0, 1024).includes('%PDF-')

// Every page's text of a report's PDF.
export function readReportPages(file) {
  if (!isPdf(file)) throw httpError('Upload the report as a PDF', 415)
  let pages
  try {
    pages = pdfPages(file, { maxPages: MAX_PAGES, maxText: MAX_TEXT, maxInflated: MAX_INFLATED })
  } catch (error) {
    if (error.statusCode) throw httpError(error.message === 'The PDF is encrypted' ? 'The PDF needs a password to open' : error.message, error.statusCode)
    throw httpError('The PDF could not be read', 422)
  }
  if (pages.join('').replace(/\s/g, '').length < 200) throw httpError('No text was found in the PDF. A scanned report has none to read.', 422)
  return pages
}

function reportText(file, type) {
  if (!isPdf(file)) return documentText(file, type)
  const pages = readReportPages(file)
  return statementPages(pages) ?? pages.join('\n\n')
}

function parseReply(text) {
  const body = String(text).replace(/^[\s\S]*?(\{)/, '$1').replace(/\}[^}]*$/, '}')
  try {
    const value = JSON.parse(body)
    if (value && typeof value === 'object') return value
  } catch {}
  throw httpError('Omaha did not return figures it could read; try again', 502)
}

// ai: { streamChat } or null; profile(): { adviser }; getAsset(id);
// companyFigures(id): what the market data holds for the asset, or null.
export function createReportReader({ ai, model, reasoningEffort, profile, getAsset, companyFigures, today = () => new Date().toISOString().slice(0, 10) }) {
  async function propose(assetId, { file, type = '' }) {
    if (!ai) throw httpError('Omaha is not set up on this server', 503)
    if (!profile().adviser) throw httpError('Omaha is off; turn it on in Settings', 409)
    const asset = getAsset(assetId)
    if (asset.kind !== 'stock') throw httpError('Only a stock has a company report to read', 400)
    const text = reportText(file, type)
    const reply = await ai.streamChat({
      purpose: 'report',
      model,
      reasoningEffort,
      messages: [
        { role: 'system', content: REPORT_PROMPT },
        { role: 'user', content: `The company: ${asset.name} (${asset.symbol}).\n\nReport text:\n${text.slice(0, MAX_PROMPT_TEXT)}` }
      ]
    })
    const value = parseReply(reply.text)
    const note = String(value.note ?? '').slice(0, 400)
    if (value.matches === false) throw httpError(`This report is not about ${asset.name}. ${note}`.trim(), 422)
    const periodEnd = /^\d{4}-\d{2}-\d{2}$/.test(String(value.periodEnd ?? '')) ? value.periodEnd : null
    const currency = /^[A-Z]{3}$/.test(String(value.currency ?? '')) ? value.currency : null
    const unit = Number(value.unit)
    if (!periodEnd || !currency || !UNITS.has(unit)) throw httpError(`No fiscal year could be read from it.${note ? ` ${note}` : ''}`, 422)
    if (periodEnd > today()) throw httpError(`The report's fiscal year ends ${periodEnd}, after today`, 422)
    const scaled = Object.fromEntries(Object.entries(value.figures ?? {}).map(([field, amount]) => [field, amount === null || amount === '' ? null : Math.round(Number(amount) * unit)]))
    const figures = cleanReportFigures(scaled)
    // Operating earnings, when not printed: income before tax plus interest.
    const derived = figures.operatingEarnings === undefined && figures.pretaxIncome !== undefined && figures.interestExpense !== undefined
    if (derived) figures.operatingEarnings = figures.pretaxIncome + figures.interestExpense
    const known = companyFigures(assetId)
    const covered = known?.years.find((year) => !known.reportYears.includes(year.periodEnd) && Math.abs(Date.parse(year.periodEnd) - Date.parse(periodEnd)) <= MONTH_MS)
    return {
      periodEnd,
      currency,
      figures,
      derived: derived ? ['operatingEarnings'] : [],
      note,
      // Why it cannot be saved, shown with the figures.
      problem: covered ? `The market data already has the fiscal year ending ${covered.periodEnd}.`
        : known && known.currency !== currency ? `This company's figures are in ${known.currency}; the report is in ${currency}.`
          : null,
      characters: text.length
    }
  }
  return { propose }
}
