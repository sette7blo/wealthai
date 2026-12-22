// The only code that calls the AI provider: an OpenAI-compatible chat
// completions endpoint with streaming and tool calls (configuration.md, AI).
// The API key is sent as a Bearer token and never appears in an error.

import { readUsage } from './usage.js'

export const TIMEOUT_MS = 300 * 1000
const MAX_DETAIL = 200
// Steps in one web search: look, then open what looks best. Each step bills
// every page read so far again; at the limit xAI answers with what it has.
const SEARCH_TURNS = 2

function httpError(message, statusCode) {
  return Object.assign(new Error(message), { statusCode })
}

// Removes the key, and anything shaped like one, from a provider message.
export function redactKey(text, apiKey) {
  let out = String(text ?? '')
  if (apiKey) out = out.split(apiKey).join('[key]')
  return out.replace(/\b(?:sk|xai)-[A-Za-z0-9_*.-]{6,}/g, '[key]').slice(0, MAX_DETAIL)
}

async function providerMessage(response, apiKey) {
  try {
    const body = await response.json()
    return redactKey(body?.error?.message ?? body?.error ?? body?.message ?? '', apiKey)
  } catch {
    return ''
  }
}

// Server-sent events from a fetch body, one parsed `data:` payload at a time.
async function* events(body) {
  const decoder = new TextDecoder()
  let buffer = ''
  for await (const chunk of body) {
    buffer += decoder.decode(chunk, { stream: true })
    let end
    while ((end = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, end).trim()
      buffer = buffer.slice(end + 1)
      if (!line.startsWith('data:')) continue
      const data = line.slice(5).trim()
      if (data === '[DONE]') return
      try {
        yield JSON.parse(data)
      } catch {
        // A line that is not JSON is skipped; the answer so far stands.
      }
    }
  }
}

// Those known to take stream_options, to send what a stream used at its end;
// another may refuse a request that has it, so it is read there if it comes.
const TAKES_STREAM_OPTIONS = /^https:\/\/api\.(?:x\.ai|openai\.com)(?:\/|$)/

// onUsage({ purpose, model, usage }): once for each request the provider took,
// with usage null when it did not say (a stream that ended early).
export function createAiClient({ baseUrl, apiKey = '', fetch = globalThis.fetch, timeoutMs = TIMEOUT_MS, onUsage: log = () => {} }) {
  const base = String(baseUrl).replace(/\/+$/, '')
  const streamOptions = TAKES_STREAM_OPTIONS.test(base) ? { stream_options: { include_usage: true } } : {}

  // Stopped or timed out while waiting: the provider may still bill it.
  const gaveUp = (error) => error?.name === 'TimeoutError' || error?.name === 'AbortError'
  const tell = (entry, own) => {
    log(entry)
    own(entry)
  }

  // One streamed answer. onText gets each piece of text as it arrives; the
  // result is the whole text and the tool calls the model asked for.
  // patience: how long this one may take, when longer than usual.
  async function streamChat({ model, messages, tools = [], toolChoice = null, reasoningEffort = null, onText = () => {}, signal = null, patience = timeoutMs, purpose = 'answer', onUsage = () => {} }) {
    const timeout = AbortSignal.timeout(patience)
    let response
    try {
      response = await fetch(`${base}/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}) },
        body: JSON.stringify({ model, messages, stream: true, ...streamOptions, ...(tools.length ? { tools, ...(toolChoice ? { tool_choice: { type: 'function', function: { name: toolChoice } } } : {}) } : {}), ...(reasoningEffort ? { reasoning_effort: reasoningEffort } : {}) }),
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout
      })
    } catch (error) {
      if (gaveUp(error)) tell({ purpose, model, usage: null }, onUsage)
      if (error?.name === 'TimeoutError') throw httpError('The AI service did not answer in time', 504)
      if (error?.name === 'AbortError') throw httpError('The question was stopped', 499)
      throw httpError('The AI service could not be reached', 502)
    }
    if (response.status === 401 || response.status === 403) {
      const detail = response.status === 403 ? await providerMessage(response, apiKey) : ''
      throw httpError(detail ? `The AI service declined the request: ${detail}` : 'The AI service refused the API key; check AI_API_KEY', 502)
    }
    if (response.status === 429) throw httpError('The AI service is busy or out of credit; try again later', 503)
    if (!response.ok || !response.body) {
      const detail = await providerMessage(response, apiKey)
      throw httpError(`The AI service answered ${response.status}${detail ? `: ${detail}` : ''}`, 502)
    }

    let text = ''
    let used = null
    const calls = []
    try {
      for await (const event of events(response.body)) {
        used = readUsage(event?.usage) ?? used
        const delta = event?.choices?.[0]?.delta
        if (!delta) continue
        if (typeof delta.content === 'string' && delta.content) {
          text += delta.content
          onText(delta.content)
        }
        // Tool calls arrive in pieces keyed by index: the id and name first,
        // the JSON arguments in parts.
        for (const part of Array.isArray(delta.tool_calls) ? delta.tool_calls : []) {
          const index = Number.isInteger(part.index) ? part.index : calls.length
          const call = calls[index] ?? (calls[index] = { id: '', name: '', arguments: '' })
          if (part.id) call.id = part.id
          if (part.function?.name) call.name = part.function.name
          if (typeof part.function?.arguments === 'string') call.arguments += part.function.arguments
        }
      }
    } catch (error) {
      if (error?.name === 'TimeoutError') throw httpError('The AI service did not answer in time', 504)
      if (error?.name === 'AbortError') throw httpError('The question was stopped', 499)
      throw httpError('The AI answer was cut off', 502)
    } finally {
      tell({ purpose, model, usage: used }, onUsage)
    }
    return { text, toolCalls: calls.filter((call) => call && call.name) }
  }

  // One web search through xAI's Responses API (its web_search tool works
  // nowhere else): the model searches, reads and answers with text. The
  // result is that text and every URL the searches returned, to check the
  // answer's sources against.
  async function searchWeb({ model, instructions, query, reasoningEffort = null, signal = null, onUsage = () => {} }) {
    const timeout = AbortSignal.timeout(timeoutMs)
    let response
    try {
      response = await fetch(`${base}/responses`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}) },
        body: JSON.stringify({ model, input: [{ role: 'system', content: instructions }, { role: 'user', content: query }], tools: [{ type: 'web_search' }], include: ['no_inline_citations'], max_turns: SEARCH_TURNS, ...(reasoningEffort ? { reasoning: { effort: reasoningEffort } } : {}) }),
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout
      })
    } catch (error) {
      if (gaveUp(error)) tell({ purpose: 'search', model, usage: null }, onUsage)
      if (error?.name === 'TimeoutError') throw httpError('The web search did not answer in time', 504)
      if (error?.name === 'AbortError') throw httpError('The question was stopped', 499)
      throw httpError('The web search could not be reached', 502)
    }
    if (response.status === 429) throw httpError('The AI service is busy or out of credit; try again later', 503)
    if (!response.ok) {
      const detail = await providerMessage(response, apiKey)
      throw httpError(`The web search answered ${response.status}${detail ? `: ${detail}` : ''}`, 502)
    }
    const answer = await response.json().catch(() => null)
    tell({ purpose: 'search', model, usage: readUsage(answer?.usage) }, onUsage)
    const output = Array.isArray(answer?.output) ? answer.output : []
    const text = output.filter((item) => item?.type === 'message').flatMap((item) => (Array.isArray(item.content) ? item.content : []))
      .filter((part) => part?.type === 'output_text' && typeof part.text === 'string').map((part) => part.text).join('\n')
    const sources = output.filter((item) => item?.type === 'web_search_call')
      .flatMap((item) => [item.action?.url, ...(Array.isArray(item.action?.sources) ? item.action.sources.map((source) => source?.url) : [])])
      .filter((url) => typeof url === 'string')
    return { text, sources, searches: output.filter((item) => item?.type === 'web_search_call').length }
  }

  return { streamChat, searchWeb }
}
