import { readJsonBody, sendJson } from '../shared/http.js'

const TRANSACTION = /^\/api\/transactions\/(\d+)$/
const CONFIRM = /^\/api\/transactions\/(\d+)\/confirm-price$/
const MAX_IMPORT_BYTES = 3 * 1024 * 1024

function optionalId(value) {
  if (value === null || value === '') return null
  const number = Number(value)
  return Number.isInteger(number) && number > 0 ? number : -1
}

export function createTransactionRoutes(service) {
  async function handle(req, res, url) {
    const path = url.pathname
    if (path === '/api/transactions') {
      if (req.method === 'GET') {
        const query = url.searchParams
        sendJson(res, 200, { transactions: service.list({ accountId: optionalId(query.get('account')), assetId: optionalId(query.get('asset')), type: query.get('type') || null }) })
        return true
      }
      if (req.method === 'POST') {
        sendJson(res, 201, { transaction: service.create(await readJsonBody(req)) })
        return true
      }
      sendJson(res, 405, { error: 'Method not allowed' })
      return true
    }

    if (path === '/api/transactions/import/preview' || path === '/api/transactions/import') {
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'Method not allowed' })
        return true
      }
      const body = await readJsonBody(req, { maxBytes: MAX_IMPORT_BYTES, tooLargeMessage: 'The file is too large' })
      if (path.endsWith('/preview')) sendJson(res, 200, { preview: service.importPreview(body) })
      else {
        try {
          sendJson(res, 201, service.importCommit(body))
        } catch (error) {
          if (error.preview) sendJson(res, 400, { error: error.message, preview: error.preview })
          else throw error
        }
      }
      return true
    }

    const confirm = CONFIRM.exec(path)
    if (confirm) {
      if (req.method !== 'POST') sendJson(res, 405, { error: 'Method not allowed' })
      else {
        service.confirmPrice(Number(confirm[1]))
        res.writeHead(204)
        res.end()
      }
      return true
    }

    const match = TRANSACTION.exec(path)
    if (!match) return false
    const id = Number(match[1])
    if (req.method === 'GET') sendJson(res, 200, { transaction: service.get(id) })
    else if (req.method === 'PATCH') sendJson(res, 200, { transaction: service.update(id, await readJsonBody(req)) })
    else if (req.method === 'DELETE') {
      service.remove(id)
      res.writeHead(204)
      res.end()
    } else sendJson(res, 405, { error: 'Method not allowed' })
    return true
  }
  return { handle }
}
