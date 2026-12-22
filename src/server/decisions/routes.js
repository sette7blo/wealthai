import { readJsonBody, sendJson } from '../shared/http.js'

const DECISION = /^\/api\/decisions\/(\d+)$/

export function createDecisionRoutes(service) {
  async function handle(req, res, url) {
    if (url.pathname === '/api/decisions') {
      const asset = url.searchParams.get('asset')
      if (req.method === 'GET') sendJson(res, 200, { decisions: service.list({ assetId: asset ? Number(asset) || -1 : null }) })
      else if (req.method === 'POST') sendJson(res, 201, { decision: service.create(await readJsonBody(req)) })
      else sendJson(res, 405, { error: 'Method not allowed' })
      return true
    }
    const match = DECISION.exec(url.pathname)
    if (!match) return false
    if (req.method === 'DELETE') {
      service.remove(Number(match[1]))
      res.writeHead(204)
      res.end()
    } else sendJson(res, 405, { error: 'Method not allowed' })
    return true
  }
  return { handle }
}
