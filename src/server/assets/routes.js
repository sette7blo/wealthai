import { readJsonBody, sendJson } from '../shared/http.js'

const ASSET = /^\/api\/assets\/(\d+)$/
const LOGO = /^\/api\/assets\/(\d+)\/logo$/
const CONFIRM_VALUE = /^\/api\/assets\/(\d+)\/confirm-value$/
const BREAKDOWN = /^\/api\/assets\/(\d+)\/breakdown$/

export function createAssetRoutes(service, breakdowns) {
  async function handle(req, res, url) {
    if (url.pathname === '/api/assets') {
      if (req.method === 'GET') {
        sendJson(res, 200, { assets: service.listAssets() })
        return true
      }
      if (req.method === 'POST') {
        try {
          sendJson(res, 201, { asset: await service.createAsset(await readJsonBody(req)) })
        } catch (error) {
          // A duplicate names the asset that exists, so a client can use it.
          if (error.statusCode === 409 && error.assetId) sendJson(res, 409, { error: error.message, assetId: error.assetId })
          else throw error
        }
        return true
      }
      sendJson(res, 405, { error: 'Method not allowed' })
      return true
    }
    const logo = LOGO.exec(url.pathname)
    if (logo) {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        sendJson(res, 405, { error: 'Method not allowed' })
        return true
      }
      const { mime, data } = service.getLogo(Number(logo[1]))
      // Stored bytes were checked to be a raster image; the headers keep a
      // browser from reading them as anything else.
      res.writeHead(200, {
        'Content-Type': mime,
        'Content-Length': data.length,
        'Cache-Control': 'private, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'"
      })
      res.end(req.method === 'HEAD' ? undefined : Buffer.from(data))
      return true
    }
    const split = BREAKDOWN.exec(url.pathname)
    if (split) {
      const id = Number(split[1])
      if (req.method === 'GET') sendJson(res, 200, breakdowns.getBreakdown(id))
      else if (req.method === 'PUT') sendJson(res, 200, { breakdown: breakdowns.saveBreakdown(id, await readJsonBody(req)) })
      else if (req.method === 'DELETE') {
        breakdowns.deleteBreakdown(id)
        res.writeHead(204)
        res.end()
      } else sendJson(res, 405, { error: 'Method not allowed' })
      return true
    }
    const confirm = CONFIRM_VALUE.exec(url.pathname)
    if (confirm) {
      if (req.method === 'POST') sendJson(res, 200, { asset: service.confirmValue(Number(confirm[1])) })
      else sendJson(res, 405, { error: 'Method not allowed' })
      return true
    }
    const match = ASSET.exec(url.pathname)
    if (!match) return false
    const id = Number(match[1])
    if (req.method === 'GET') sendJson(res, 200, { asset: service.getAsset(id) })
    else if (req.method === 'PATCH') sendJson(res, 200, { asset: service.updateAsset(id, await readJsonBody(req)) })
    else if (req.method === 'DELETE') {
      service.deleteAsset(id)
      res.writeHead(204)
      res.end()
    } else sendJson(res, 405, { error: 'Method not allowed' })
    return true
  }
  return { handle }
}
