import { readJsonBody, sendJson } from '../shared/http.js'

export function createProfileRoutes(service) {
  async function handle(req, res, url) {
    if (url.pathname !== '/api/profile') return false
    if (req.method === 'GET') {
      sendJson(res, 200, { profile: service.getProfile() })
      return true
    }
    if (req.method === 'PATCH') {
      sendJson(res, 200, { profile: service.updateProfile(await readJsonBody(req)) })
      return true
    }
    sendJson(res, 405, { error: 'Method not allowed' })
    return true
  }
  return { handle }
}
