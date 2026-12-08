import { readJsonBody, sendJson } from '../shared/http.js'

const ACCOUNT = /^\/api\/accounts\/(\d+)$/

export function createAccountRoutes(service) {
  async function handle(req, res, url) {
    if (url.pathname === '/api/accounts') {
      if (req.method === 'GET') {
        sendJson(res, 200, { accounts: service.listAccounts() })
        return true
      }
      if (req.method === 'POST') {
        sendJson(res, 201, { account: service.createAccount(await readJsonBody(req)) })
        return true
      }
      sendJson(res, 405, { error: 'Method not allowed' })
      return true
    }
    const match = ACCOUNT.exec(url.pathname)
    if (!match) return false
    const id = Number(match[1])
    if (req.method === 'GET') sendJson(res, 200, { account: service.getAccount(id) })
    else if (req.method === 'PATCH') sendJson(res, 200, { account: service.updateAccount(id, await readJsonBody(req)) })
    else if (req.method === 'DELETE') {
      service.deleteAccount(id)
      res.writeHead(204)
      res.end()
    } else sendJson(res, 405, { error: 'Method not allowed' })
    return true
  }
  return { handle }
}
