import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { createAdviserRoutes } from '../src/server/adviser/routes.js'

// A slow answer (a web search) keeps the stream from going quiet, and the
// keep-alive stops with the answer.
test('a slow answer sends keep-alive comments until it is done', async () => {
  const service = {
    ask: async (id, body, { emit }) => {
      emit('text', { text: 'Let me check.' })
      await new Promise((resolve) => setTimeout(resolve, 120))
      emit('done', { message: { id: 1, content: 'Let me check. Done.' } })
    }
  }
  const routes = createAdviserRoutes(service, { keepAlive: 20 })
  const server = createServer((req, res) => routes.handle(req, res, new URL(req.url, 'http://x')))
  await new Promise((resolve) => server.listen(0, resolve))
  try {
    const res = await fetch(`http://localhost:${server.address().port}/api/adviser/conversations/1/messages`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"content":"Hi"}' })
    const text = await res.text()
    const pings = text.split(': keep-alive\n\n').length - 1
    assert.ok(pings >= 3, `only ${pings} keep-alives`)
    assert.match(text, /^event: text\n/)
    assert.match(text, /event: done\ndata: .*\n\n$/)
  } finally {
    server.close()
  }
})
