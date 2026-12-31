import { readJsonBody, sendJson } from '../shared/http.js'

const LIST = '/api/adviser/conversations'
const ONE = /^\/api\/adviser\/conversations\/(\d+)$/
const MESSAGES = /^\/api\/adviser\/conversations\/(\d+)\/messages$/
const ANSWER = /^\/api\/adviser\/conversations\/(\d+)\/answer$/
const NEWS = '/api/adviser/news'
const FINDINGS = '/api/adviser/findings'
const FINDING = /^\/api\/adviser\/findings\/(\d+)$/

// The answer streams as server-sent events: `text` pieces, `tool` while the
// figures are read, then `done` or `error`. An error before the first event
// is an ordinary JSON error response.
// A comment line every KEEP_ALIVE ms, from before the first event if that is
// slow to come, keeps the stream from looking idle: a web search can leave it
// silent for minutes, and phones and proxies drop a quiet connection.
// Nothing is written once the page has gone; the answer goes on without it.
export const KEEP_ALIVE = 15_000

function eventStream(res, every = KEEP_ALIVE) {
  const write = (text) => {
    if (res.destroyed || res.writableEnded) return
    if (!res.headersSent) {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' })
    }
    res.write(text)
  }
  const timer = setInterval(() => write(': keep-alive\n\n'), every)
  timer.unref()
  const send = (event, data) => write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
  send.close = () => clearInterval(timer)
  return send
}

export function createAdviserRoutes(service, { keepAlive = KEEP_ALIVE, news = null } = {}) {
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

    // The news looked up ahead of time: whether it can be, and how it went.
    if (news && url.pathname === NEWS) {
      if (req.method === 'GET') sendJson(res, 200, news.status())
      else sendJson(res, 405, { error: 'Method not allowed' })
      return true
    }

    // What Omaha found on the web about a company; the owner deletes them.
    if (url.pathname === FINDINGS) {
      const assetId = Number(params.get('assetId'))
      if (req.method !== 'GET') sendJson(res, 405, { error: 'Method not allowed' })
      else if (!Number.isInteger(assetId) || assetId <= 0) sendJson(res, 400, { error: 'assetId must name an asset' })
      else sendJson(res, 200, { findings: service.listFindings(assetId) })
      return true
    }
    const finding = FINDING.exec(url.pathname)
    if (finding) {
      if (req.method !== 'DELETE') sendJson(res, 405, { error: 'Method not allowed' })
      else {
        service.removeFinding(Number(finding[1]))
        res.writeHead(204)
        res.end()
      }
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

    // Stops the answer being written; its question is not kept.
    const answer = ANSWER.exec(url.pathname)
    if (answer) {
      if (req.method !== 'DELETE') sendJson(res, 405, { error: 'Method not allowed' })
      else {
        service.stopAnswer(Number(answer[1]))
        res.writeHead(204)
        res.end()
      }
      return true
    }

    const messages = MESSAGES.exec(url.pathname)
    if (messages) {
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'Method not allowed' })
        return true
      }
      const body = await readJsonBody(req)
      // Closing the page does not stop the answer: it is kept for later.
      const emit = eventStream(res, keepAlive)
      res.on('close', emit.close)
      try {
        await service.ask(Number(messages[1]), body, { emit })
      } catch (error) {
        if (!res.headersSent && !res.destroyed) throw error
        if (!error.statusCode) console.error(error)
        emit('error', { error: error.statusCode ? error.message : 'Omaha could not answer' })
      } finally {
        emit.close()
      }
      if (!res.destroyed) res.end()
      return true
    }
    return false
  }
  return { handle }
}
