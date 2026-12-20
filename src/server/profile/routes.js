import { readJsonBody, sendJson } from '../shared/http.js'

export function createProfileRoutes(service) {
  async function handle(req, res, url) {
    const proposal = /^\/api\/profile\/proposals\/([\w-]+)(\/accept)?$/.exec(url.pathname)
    if (proposal) {
      if (proposal[2] && req.method === 'POST') sendJson(res, 200, { profile: service.acceptProposal(proposal[1]) })
      else if (!proposal[2] && req.method === 'DELETE') sendJson(res, 200, { profile: service.dismissProposal(proposal[1]) })
      else sendJson(res, 405, { error: 'Method not allowed' })
      return true
    }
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
