import { readJsonBody, readRequestBuffer, sendJson } from '../shared/http.js'
import { MAX_DOCUMENT_BYTES } from './fetch-document.js'
import { MAX_REPORT_BYTES } from './report-reader.js'

const FACT_SHEET = /^\/api\/assets\/(\d+)\/fact-sheet$/
const KEPT = /^\/api\/assets\/(\d+)\/reports(?:\/(\d+))?$/
const REPORT = /^\/api\/assets\/(\d+)\/annual-report$/

// POST a JSON { url } to read a linked fact sheet, or the file itself, a PDF,
// an .xlsx or a CSV, with its content type (10 MB at most). The answer is a
// proposal.
const FILE_TYPES = new Set(['application/pdf', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'text/csv', 'application/octet-stream'])
// POST a company's annual report, a PDF (25 MB at most): the answer is a
// proposed fiscal year.
export function createFactSheetRoutes(service, reports, kept) {
  // The reports kept: GET lists them, POST keeps a PDF's text (?title=&periodEnd=).
  async function handleKept(req, res, url, assetId, id) {
    if (id === null && req.method === 'GET') sendJson(res, 200, { reports: kept.list(assetId) })
    else if (id === null && req.method === 'POST') {
      const file = await readRequestBuffer(req, { maxBytes: MAX_REPORT_BYTES, tooLargeMessage: 'The file is larger than 25 MB' })
      sendJson(res, 201, kept.keep(assetId, { file, title: url.searchParams.get('title'), periodEnd: url.searchParams.get('periodEnd') }))
    } else if (id !== null && req.method === 'DELETE') {
      kept.remove(assetId, id)
      res.writeHead(204)
      res.end()
    } else sendJson(res, 405, { error: 'Method not allowed' })
    return true
  }

  async function handle(req, res, url) {
    const keep = KEPT.exec(url.pathname)
    if (keep) return handleKept(req, res, url, Number(keep[1]), keep[2] ? Number(keep[2]) : null)
    const report = REPORT.exec(url.pathname)
    if (report) {
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'Method not allowed' })
        return true
      }
      const type = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase()
      if (type !== 'application/pdf' && type !== 'application/octet-stream') {
        sendJson(res, 415, { error: 'Upload the report as a PDF' })
        return true
      }
      const file = await readRequestBuffer(req, { maxBytes: MAX_REPORT_BYTES, tooLargeMessage: 'The file is larger than 25 MB' })
      sendJson(res, 200, { proposal: await reports.propose(Number(report[1]), { file, type }) })
      return true
    }
    const match = FACT_SHEET.exec(url.pathname)
    if (!match) return false
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'Method not allowed' })
      return true
    }
    const id = Number(match[1])
    const type = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase()
    let proposal
    if (FILE_TYPES.has(type)) {
      const file = await readRequestBuffer(req, { maxBytes: MAX_DOCUMENT_BYTES, tooLargeMessage: 'The file is larger than 10 MB' })
      proposal = await service.propose(id, { file, type })
    } else {
      const body = await readJsonBody(req)
      proposal = await service.propose(id, { url: body.url })
    }
    sendJson(res, 200, { proposal })
    return true
  }
  return { handle }
}
