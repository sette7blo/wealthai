import { readJsonBody, sendJson } from '../shared/http.js'

const PRICES = /^\/api\/assets\/(\d+)\/prices$/
const ANNOUNCEMENTS = /^\/api\/assets\/(\d+)\/announcements$/
const REPORT_YEAR = /^\/api\/assets\/(\d+)\/report-years(?:\/(\d{4}-\d{2}-\d{2}))?$/
const PRICE = /^\/api\/assets\/(\d+)\/prices\/(\d{4}-\d{2}-\d{2})$/

function methodNotAllowed(res) {
  sendJson(res, 405, { error: 'Method not allowed' })
  return true
}

export function createMarketDataRoutes(service) {
  async function handle(req, res, url) {
    const path = url.pathname

    if (path === '/api/market-data/status') {
      if (req.method !== 'GET') return methodNotAllowed(res)
      sendJson(res, 200, service.status())
      return true
    }

    if (path === '/api/market-data/refresh') {
      if (req.method !== 'POST') return methodNotAllowed(res)
      sendJson(res, 200, { run: await service.refresh() })
      return true
    }

    if (path === '/api/market-data/search') {
      if (req.method !== 'GET') return methodNotAllowed(res)
      sendJson(res, 200, { results: await service.search(url.searchParams.get('source') ?? 'yahoo', url.searchParams.get('q')) })
      return true
    }

    if (path === '/api/currencies') {
      if (req.method !== 'GET') return methodNotAllowed(res)
      sendJson(res, 200, { currencies: service.fxTable().currencies() })
      return true
    }

    let match = ANNOUNCEMENTS.exec(path)
    if (match) {
      if (req.method !== 'GET') return methodNotAllowed(res)
      sendJson(res, 200, await service.announcements(Number(match[1])))
      return true
    }

    match = PRICES.exec(path)
    if (match) {
      const assetId = Number(match[1])
      if (req.method === 'GET') {
        sendJson(res, 200, { prices: service.history(assetId, url.searchParams.get('from')) })
        return true
      }
      if (req.method === 'POST') {
        sendJson(res, 201, { price: service.setPrice(assetId, await readJsonBody(req)) })
        return true
      }
      return methodNotAllowed(res)
    }

    // A fiscal year read from the company's report: POST saves it, DELETE
    // with its date removes it.
    match = REPORT_YEAR.exec(path)
    if (match) {
      const assetId = Number(match[1])
      if (req.method === 'POST' && !match[2]) {
        sendJson(res, 201, { year: service.saveReportYear(assetId, await readJsonBody(req)) })
        return true
      }
      if (req.method === 'DELETE' && match[2]) {
        service.removeReportYear(assetId, match[2])
        res.writeHead(204)
        res.end()
        return true
      }
      return methodNotAllowed(res)
    }

    match = PRICE.exec(path)
    if (match) {
      if (req.method !== 'DELETE') return methodNotAllowed(res)
      await service.removePrice(Number(match[1]), match[2])
      res.writeHead(204)
      res.end()
      return true
    }

    return false
  }

  return { handle }
}
