// The answers being written now, one per conversation. An answer belongs to
// the server, not to the page that asked: closing the page leaves it going,
// and a page opened later reads the text so far from here. Kept in memory;
// what a restart leaves unanswered is cleared by the service.
import { httpError } from '../shared/http.js'

export function createAnswers(now = Date.now) {
  const running = new Map()

  function start(conversationId) {
    if (running.has(conversationId)) throw httpError('Omaha is still answering your last question here', 409)
    const answer = { text: '', tool: null, startedAt: now(), stop: new AbortController() }
    running.set(conversationId, answer)
    return answer
  }

  // What a page shows meanwhile; null when nothing is being answered.
  function progress(conversationId) {
    const answer = running.get(conversationId)
    return answer ? { text: answer.text, tool: answer.tool, elapsedMs: now() - answer.startedAt } : null
  }

  function stop(conversationId) {
    const answer = running.get(conversationId)
    answer?.stop.abort()
    return Boolean(answer)
  }

  return {
    start,
    progress,
    stop,
    stopAll: () => { for (const id of running.keys()) stop(id) },
    finish: (conversationId) => running.delete(conversationId),
    has: (conversationId) => running.has(conversationId)
  }
}
