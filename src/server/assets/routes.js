import { readJsonBody, sendJson } from '../shared/http.js'

const ASSET = /^\/api\/assets\/(\d+)$/

export function createAssetRoutes(service) {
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
