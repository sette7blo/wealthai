import { readJsonBody, sendJson } from '../shared/http.js'

const LIMITS = /^\/api\/assets\/(\d+)\/limits$/

export function createMomentRoutes(service) {
  async function handle(req, res, url) {
    if (url.pathname === '/api/moments') {
      if (req.method === 'GET') sendJson(res, 200, { moments: service.list() })
      else sendJson(res, 405, { error: 'Method not allowed' })
      return true
    }
    if (url.pathname === '/api/moments/dismiss') {
      if (req.method === 'POST') {
        service.dismiss(await readJsonBody(req))
        sendJson(res, 200, { moments: service.list() })
      } else sendJson(res, 405, { error: 'Method not allowed' })
      return true
    }
    const match = LIMITS.exec(url.pathname)
    if (!match) return false
    if (req.method === 'GET') sendJson(res, 200, { limits: service.limits(Number(match[1])) })
    else if (req.method === 'PUT') sendJson(res, 200, { limits: service.setLimits(Number(match[1]), await readJsonBody(req)) })
    else sendJson(res, 405, { error: 'Method not allowed' })
    return true
  }
  return { handle }
}
