// What the AI provider's requests used and cost (instruction.md 9.20). The
// cost is the provider's own figure, never worked out from a price list. A
// request that ended early has none: it is counted as not known. No text is
// kept here.
import { createAiUsageRepository } from '../db/repositories/ai-usage.js'

const TICKS_IN_USD = 1e10
const count = (value) => (Number.isFinite(value) && value >= 0 ? value : null)

// Usage as chat completions and the Responses API write it. Out is all that
// was not in: some leave the thinking out of their output count.
export function readUsage(raw) {
  if (!raw || typeof raw !== 'object') return null
  const input = count(raw.prompt_tokens ?? raw.input_tokens)
  const written = count(raw.completion_tokens ?? raw.output_tokens)
  const total = count(raw.total_tokens)
  if (input === null || written === null) return null
  const ticks = count(raw.cost_in_usd_ticks)
  return {
    input,
    cached: count(raw.prompt_tokens_details?.cached_tokens ?? raw.input_tokens_details?.cached_tokens) ?? 0,
    output: total === null ? written : Math.max(written, total - input),
    costUsd: ticks === null ? null : ticks / TICKS_IN_USD
  }
}

// Adds up the requests of one answer.
export function createTally() {
  const sum = { requests: 0, searches: 0, input: 0, output: 0, costUsd: null, complete: true }
  function add({ purpose, usage }) {
    sum.requests += 1
    if (purpose === 'search') sum.searches += 1
    if (!usage) { sum.complete = false; return }
    sum.input += usage.input
    sum.output += usage.output
    if (usage.costUsd !== null) sum.costUsd = (sum.costUsd ?? 0) + usage.costUsd
    else sum.uncosted = true
  }
  // Null when the provider told nothing at all.
  function result() {
    if (!sum.input && !sum.output) return null
    const { uncosted, ...rest } = sum
    return { ...rest, complete: sum.complete && !(uncosted && sum.costUsd !== null) }
  }
  return { add, result }
}

export function createUsageLog(db, { today }) {
  const repository = createAiUsageRepository(db)
  const record = ({ purpose, model, usage }) => repository.insert({ date: today(), purpose, model, ...(usage ?? { input: null, cached: null, output: null, costUsd: null }) })

  function month(key) {
    const purposes = repository.month(key).map((row) => ({
      purpose: row.purpose, requests: Number(row.requests), unknown: Number(row.unknown),
      input: Number(row.input ?? 0), output: Number(row.output ?? 0), costUsd: row.cost_usd
    }))
    const costs = purposes.filter((row) => row.costUsd !== null)
    const sum = (field) => purposes.reduce((total, row) => total + row[field], 0)
    return { month: key, requests: sum('requests'), unknown: sum('unknown'), input: sum('input'), output: sum('output'), costUsd: costs.length ? costs.reduce((total, row) => total + row.costUsd, 0) : null, purposes }
  }

  function summary() {
    const [year, number] = today().split('-').map(Number)
    const before = number === 1 ? `${year - 1}-12` : `${year}-${String(number - 1).padStart(2, '0')}`
    return { since: repository.firstDate(), current: month(today().slice(0, 7)), previous: month(before) }
  }
  return { record, summary }
}
