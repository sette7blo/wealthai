import { readJsonBody, readRequestBuffer, sendJson } from '../shared/http.js'
import { MAX_DOCUMENT_BYTES } from './fetch-document.js'

const FACT_SHEET = /^\/api\/assets\/(\d+)\/fact-sheet$/

// POST a JSON { url } to read a linked fact sheet, or the PDF itself with
// Content-Type: application/pdf (10 MB at most). The answer is a proposal.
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
    if (type === 'application/pdf') {
      const pdf = await readRequestBuffer(req, { maxBytes: MAX_DOCUMENT_BYTES, tooLargeMessage: 'The PDF is larger than 10 MB' })
      proposal = await service.propose(id, { pdf })
    } else {
      const body = await readJsonBody(req)
      proposal = await service.propose(id, { url: body.url })
    }
    sendJson(res, 200, { proposal })
    return true
  }
  return { handle }
}
