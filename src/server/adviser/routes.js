import { readJsonBody, sendJson } from '../shared/http.js'

const LIST = '/api/adviser/conversations'
const ONE = /^\/api\/adviser\/conversations\/(\d+)$/
const MESSAGES = /^\/api\/adviser\/conversations\/(\d+)\/messages$/

// The answer streams as server-sent events: `text` pieces, `tool` while the
// figures are read, then `done` or `error`. An error before the first event
// is an ordinary JSON error response.
function eventStream(res) {
  const send = (event, data) => {
    if (!res.headersSent) {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' })
    }
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
  }
  return send
}

export function createAdviserRoutes(service) {
  async function handle(req, res, url) {
    if (!url.pathname.startsWith('/api/adviser/')) return false
    const params = url.searchParams

    if (url.pathname === LIST) {
      if (req.method === 'GET') {
        const id = Number(params.get('id'))
        sendJson(res, 200, { conversations: service.list({ focusKind: params.get('focus') || null, focusId: Number.isInteger(id) && id > 0 ? id : null }) })
      } else if (req.method === 'POST') sendJson(res, 201, { conversation: service.create(await readJsonBody(req)) })
      else if (req.method === 'DELETE') sendJson(res, 200, service.removeAll())
      else sendJson(res, 405, { error: 'Method not allowed' })
      return true
    }

    const one = ONE.exec(url.pathname)
    if (one) {
      const id = Number(one[1])
      if (req.method === 'GET') sendJson(res, 200, { conversation: service.get(id) })
      else if (req.method === 'DELETE') {
        service.remove(id)
        res.writeHead(204)
        res.end()
      } else sendJson(res, 405, { error: 'Method not allowed' })
      return true
    }

    const messages = MESSAGES.exec(url.pathname)
    if (messages) {
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'Method not allowed' })
        return true
      }
      const body = await readJsonBody(req)
      // Closing the page stops the question, and the provider call with it.
      const stop = new AbortController()
      res.on('close', () => { if (!res.writableFinished) stop.abort() })
      const emit = eventStream(res)
      try {
        await service.ask(Number(messages[1]), body, { emit, signal: stop.signal })
      } catch (error) {
        if (!res.headersSent) throw error
        if (!error.statusCode) console.error(error)
        emit('error', { error: error.statusCode ? error.message : 'The Adviser could not answer' })
      }
      res.end()
      return true
    }
    return false
  }
  return { handle }
}
