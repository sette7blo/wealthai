import { readJsonBody, sendJson } from '../shared/http.js'

const LIST = '/api/adviser/letters'
const ONE = /^\/api\/adviser\/letters\/(\d{4})$/
const WRITING = /^\/api\/adviser\/letters\/(\d{4})\/writing$/

export function createLetterRoutes(service) {
  const empty = (res) => {
    res.writeHead(204)
    res.end()
  }

  async function handle(req, res, url) {
    if (url.pathname === LIST) {
      if (req.method === 'GET') sendJson(res, 200, service.overview())
      else sendJson(res, 405, { error: 'Method not allowed' })
      return true
    }
    const one = ONE.exec(url.pathname)
    if (one) {
      const year = Number(one[1])
      if (req.method === 'GET') sendJson(res, 200, service.get(year))
      // 202: it is written after this answer; GET shows how far it is.
      else if (req.method === 'POST') sendJson(res, 202, { writing: service.write(year, await readJsonBody(req)).writing })
      else if (req.method === 'DELETE') {
        service.remove(year)
        empty(res)
      } else sendJson(res, 405, { error: 'Method not allowed' })
      return true
    }
    // Stops the letter being written.
    const writing = WRITING.exec(url.pathname)
    if (!writing) return false
    if (req.method === 'DELETE') {
      service.stop(Number(writing[1]))
      empty(res)
    } else sendJson(res, 405, { error: 'Method not allowed' })
    return true
  }
  return { handle }
}
