import { amount, id } from '../shared/fields.js'
import { sendJson } from '../shared/http.js'

const ASSET = /^\/api\/portfolio\/assets\/(\d+)$/
const OWNER = /^\/api\/portfolio\/assets\/(\d+)\/owner$/
const PURCHASE = /^\/api\/portfolio\/assets\/(\d+)\/purchase$/

function accountFilter(url) {
  const value = url.searchParams.get('account')
  if (!value) return null
  const account = Number(value)
  return Number.isInteger(account) && account > 0 ? account : -1
}

export function createPortfolioRoutes(service) {
  async function handle(req, res, url) {
    if (!url.pathname.startsWith('/api/portfolio')) return false
    if (req.method !== 'GET') {
      sendJson(res, 405, { error: 'Method not allowed' })
      return true
    }
    if (url.pathname === '/api/portfolio/summary') sendJson(res, 200, service.summary({ accountId: accountFilter(url) }))
    else if (url.pathname === '/api/portfolio/holdings') sendJson(res, 200, service.holdings({ accountId: accountFilter(url), closed: url.searchParams.get('closed') === '1' }))
    else if (url.pathname === '/api/portfolio/history') sendJson(res, 200, service.history({ accountId: accountFilter(url), range: url.searchParams.get('range') ?? 'max' }))
    else if (url.pathname === '/api/portfolio/periods') {
      const params = url.searchParams
      sendJson(res, 200, service.periods({ accountId: accountFilter(url), group: params.get('group') ?? 'year', from: params.get('from') || null, to: params.get('to') || null }))
    } else if (url.pathname === '/api/portfolio/watchlist') sendJson(res, 200, service.watchlist())
    else if (url.pathname === '/api/portfolio/look-through') sendJson(res, 200, service.lookThrough({ accountId: accountFilter(url) }))
    else if (url.pathname === '/api/portfolio/compare') sendJson(res, 200, service.compare((url.searchParams.get('assets') ?? '').split(',').filter(Boolean).map((value) => id(value, 'assets'))))
    else if (OWNER.test(url.pathname)) sendJson(res, 200, service.ownerView(Number(OWNER.exec(url.pathname)[1])))
    else if (PURCHASE.test(url.pathname)) sendJson(res, 200, service.purchase(Number(PURCHASE.exec(url.pathname)[1]), amount(url.searchParams.get('quantity') || 0, 'quantity') || null))
    else if (url.pathname === '/api/portfolio/years') sendJson(res, 200, service.years({ accountId: accountFilter(url) }))
    else if (url.pathname === '/api/portfolio/entry-checks') sendJson(res, 200, service.entryChecks({ accountId: accountFilter(url) }))
    else if (url.pathname === '/api/portfolio/accounts') sendJson(res, 200, service.accounts())
    else {
      const match = ASSET.exec(url.pathname)
      if (!match) return false
      sendJson(res, 200, service.assetPosition(Number(match[1])))
    }
    return true
  }
  return { handle }
}
