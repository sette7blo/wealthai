import { readJsonBody, readRequestBuffer, sendJson } from '../shared/http.js'
import { MAX_DOCUMENT_BYTES } from './fetch-document.js'

const FACT_SHEET = /^\/api\/assets\/(\d+)\/fact-sheet$/

// POST a JSON { url } to read a linked fact sheet, or the file itself, a PDF,
// an .xlsx or a CSV, with its content type (10 MB at most). The answer is a
// proposal.
const FILE_TYPES = new Set(['application/pdf', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'text/csv', 'application/octet-stream'])
export function createFactSheetRoutes(service) {
  async function handle(req, res, url) {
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
