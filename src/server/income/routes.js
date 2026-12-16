import { readJsonBody, sendJson } from '../shared/http.js'

const ASSET = /^\/api\/income\/assets\/(\d+)$/

function accountFilter(url) {
  const value = url.searchParams.get('account')
  if (!value) return null
  const id = Number(value)
  return Number.isInteger(id) && id > 0 ? id : -1
}

export function createIncomeRoutes(service) {
  async function handle(req, res, url) {
    if (!url.pathname.startsWith('/api/income/')) return false
    const accountId = accountFilter(url)
    if (url.pathname === '/api/income/suggestions/dismiss') {
      if (req.method !== 'POST') sendJson(res, 405, { error: 'Method not allowed' })
      else {
        service.dismiss(await readJsonBody(req))
        res.writeHead(204)
        res.end()
      }
      return true
    }
    if (req.method !== 'GET') {
      sendJson(res, 405, { error: 'Method not allowed' })
      return true
    }
    if (url.pathname === '/api/income/suggestions') sendJson(res, 200, service.suggestions({ accountId }))
    else if (ASSET.test(url.pathname)) sendJson(res, 200, service.assetRecord(Number(ASSET.exec(url.pathname)[1])))
    else if (url.pathname === '/api/income/summary') sendJson(res, 200, service.summary({ accountId }))
    else if (url.pathname === '/api/income/results') sendJson(res, 200, service.results({ accountId }))
    else if (url.pathname === '/api/income/calendar') {
      sendJson(res, 200, service.calendar({ accountId, from: url.searchParams.get('from') || null, to: url.searchParams.get('to') || null }))
    } else return false
    return true
  }
  return { handle }
}
