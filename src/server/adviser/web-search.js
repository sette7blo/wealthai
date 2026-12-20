// Omaha's web search (instruction.md 9.12): one question to xAI's web
// search, answered as dated findings, each with a source the search really
// returned. Pure but for the request.

export const SEARCH_INSTRUCTIONS = `You look up facts about a listed company on the web for an investor. Search, read the sources, and answer only with JSON, no other text:
{"findings":[{"fact":"one plain sentence of fact, with its figures and dates","url":"the source page","title":"the source's title","published":"the date the source gives, YYYY-MM-DD, or null"}]}
At most 5 findings, each from one source you read, the most recent and most reliable first (the company's own releases and filings, then established news). Facts only: no forecasts, no price targets, no advice. If nothing reliable is found, answer {"findings":[]}.`

const MAX_FINDINGS = 5
const FACT_MAX = 400
const TITLE_MAX = 200
const DATE = /^\d{4}-\d{2}-\d{2}$/

// The canonical form of a URL, to match it with the search's own: no
// fragment, no trailing slash.
const canonical = (url) => {
  try {
    const parsed = new URL(url)
    if (!['http:', 'https:'].includes(parsed.protocol)) return null
    parsed.hash = ''
    return parsed.toString().replace(/\/$/, '')
  } catch {
    return null
  }
}

// The findings in the model's answer whose source the search returned;
// any other is dropped, so a made-up link is never kept. today: no date
// after it.
export function parseFindings(text, sources, today) {
  const match = /\{[\s\S]*\}/.exec(String(text ?? ''))
  let answer
  try {
    answer = match ? JSON.parse(match[0]) : null
  } catch {
    answer = null
  }
  const seen = new Set(sources.map(canonical).filter(Boolean))
  const kept = []
  for (const entry of Array.isArray(answer?.findings) ? answer.findings : []) {
    const url = canonical(entry?.url)
    const fact = typeof entry?.fact === 'string' ? entry.fact.replace(/\s+/g, ' ').trim() : ''
    if (!url || !seen.has(url) || !fact || kept.some((other) => other.url === url)) continue
    const published = typeof entry.published === 'string' && DATE.test(entry.published) && !Number.isNaN(Date.parse(entry.published)) && entry.published <= today ? entry.published : null
    kept.push({ fact: fact.slice(0, FACT_MAX), url, title: typeof entry.title === 'string' ? entry.title.trim().slice(0, TITLE_MAX) || null : null, published })
    if (kept.length === MAX_FINDINGS) break
  }
  return kept
}

// How old a finding is, in days, from the source's date or, without one,
// the day it was checked.
export function ageInDays(finding, today) {
  const from = finding.published ?? finding.checked
  return Math.max(0, Math.round((Date.parse(today) - Date.parse(from)) / 86_400_000))
}
