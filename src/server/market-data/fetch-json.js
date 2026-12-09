// One JSON request to a market-data source, with a timeout. Sources are fixed
// public hosts, never user input. A generic browser agent is sent because the
// unofficial Yahoo endpoints refuse requests without one.
const TIMEOUT_MS = 20_000
const AGENT = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko)'

export function sourceError(source, message) {
  return Object.assign(new Error(`${source}: ${message}`), { statusCode: 502 })
}

export async function fetchJson(fetchImpl, source, url, headers = {}, init = {}) {
  let response
  try {
    response = await fetchImpl(url, { ...init, headers: { 'User-Agent': AGENT, Accept: 'application/json', ...headers }, signal: AbortSignal.timeout(TIMEOUT_MS) })
  } catch (error) {
    throw sourceError(source, error?.name === 'TimeoutError' ? 'no answer in time' : 'could not be reached')
  }
  if (response.status === 404) throw sourceError(source, 'not found')
  if (response.status === 429) throw sourceError(source, 'too many requests, try again later')
  if (!response.ok) throw sourceError(source, `answered ${response.status}`)
  try {
    return await response.json()
  } catch {
    throw sourceError(source, 'sent an unreadable answer')
  }
}

export const isoDate = (ms) => new Date(ms).toISOString().slice(0, 10)
