import { sendJson } from '../shared/http.js'

export function createAiRoutes(usageLog) {
  async function handle(req, res, url) {
    if (url.pathname !== '/api/ai/usage') return false
    if (req.method === 'GET') sendJson(res, 200, usageLog.summary())
    else sendJson(res, 405, { error: 'Method not allowed' })
    return true
  }
  return { handle }
}
