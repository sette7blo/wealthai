// News on the held companies, looked up ahead of time (instruction.md 9.23):
// while the owner sleeps, one search at a time, so that a question finds the
// news already kept. Off until the owner turns it on; the provider charges for
// each search. What was looked up is remembered, so a restart never repeats it.
import { createFindingsRepository } from '../db/repositories/findings.js'
import { parseFindings, SEARCH_INSTRUCTIONS } from './web-search.js'

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
const EVERY = 7 * DAY
export const PER_NIGHT = 3
// From 1 to 6 in the morning, by the server's clock.
const NIGHT = { from: 1, to: 6 }

export const isNight = (date) => date.getHours() >= NIGHT.from && date.getHours() < NIGHT.to

// When a stock is due again, in ms: a week after a search that worked; after
// one that failed 1, 2, 4, then 7 days, since a search that timed out may have
// been charged. Never for one not tried yet.
export function dueAt(entry) {
  if (!entry) return 0
  const tried = Date.parse(entry.tried)
  return tried + (entry.failures ? Math.min(2 ** (entry.failures - 1) * DAY - 2 * HOUR, EVERY) : EVERY)
}

// The held stock to look up now: due, the one waiting longest first, then the
// largest; null when none is or the night has had its searches.
export function nextStock(stocks, state, now) {
  const tonight = Object.values(state).filter((entry) => now - Date.parse(entry.tried) < DAY / 2).length
  if (tonight >= PER_NIGHT) return null
  return stocks.map((stock) => ({ stock, due: dueAt(state[stock.id]) })).filter(({ due }) => due <= now)
    .sort((a, b) => a.due - b.due || b.stock.weight - a.stock.weight)[0]?.stock ?? null
}

// The company's name and the topic: nothing else of the owner's leaves.
export const newsQuery = (name, today) => `${name}: news of the last month as of ${today}, such as results, guidance, financing, acquisitions, management and legal matters`

// stocks(): the held stocks, { id, symbol, name, weight }. log: { read, write },
// each stock's last search by asset id. now(): a Date.
export function createNewsLookups(db, { ai, model, reasoningEffort = null, webSearch = false, profile, stocks, log, today, now = () => new Date() }) {
  const findings = createFindingsRepository(db)
  const available = Boolean(webSearch && ai?.searchWeb)
  const read = () => log.read()
  const write = (id, entry) => log.write({ ...read(), [id]: entry })
  let looking = false

  // One search at most, when it is night and a stock is due.
  async function lookUp() {
    const owner = profile()
    if (!available || looking || !owner.adviser || !owner.adviserNews || !isNight(now())) return null
    const stock = nextStock(stocks(), read(), now().getTime())
    if (!stock) return null
    looking = true
    try {
      const before = read()[stock.id]
      const tried = now().toISOString()
      // Counted as failed until it has worked: a server stopped midway waits too.
      const attempt = { tried, checked: before?.checked ?? null, failures: (before?.failures ?? 0) + 1 }
      write(stock.id, attempt)
      const day = today()
      const query = newsQuery(stock.name || stock.symbol, day)
      const answer = await ai.searchWeb({ model, instructions: SEARCH_INSTRUCTIONS, query, reasoningEffort: reasoningEffort ? 'low' : null, purpose: 'news' })
      const found = parseFindings(answer.text, answer.sources, day)
      if (found.length) findings.add(stock.id, found, { checked: day, query })
      write(stock.id, { tried, checked: day, failures: 0 })
      return { symbol: stock.symbol, found: found.length }
    } finally {
      looking = false
    }
  }

  // The day a company's news was last looked up, also when nothing was found.
  const checkedOn = (assetId) => read()[assetId]?.checked ?? null

  function status() {
    const state = read()
    const held = stocks()
    const known = held.map((stock) => ({ symbol: stock.symbol, ...state[stock.id] })).filter((entry) => entry.tried)
    const last = known.filter((entry) => entry.checked).sort((a, b) => b.checked.localeCompare(a.checked) || b.tried.localeCompare(a.tried))[0]
    return {
      available, looking, stocks: held.length, perNight: PER_NIGHT,
      last: last ? { symbol: last.symbol, date: last.checked } : null,
      failed: looking ? [] : known.filter((entry) => entry.failures).map((entry) => entry.symbol)
    }
  }

  return { lookUp, status, checkedOn }
}
