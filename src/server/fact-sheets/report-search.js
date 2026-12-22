// Finds the passages of a company's reports that answer a question, by the
// words they share with it (BM25): the rarer a word in these reports, the more
// it counts. instruction.md 9.18. Pure.
const PASSAGE = 900
export const MAX_PASSAGES = 6
const PER_PAGE = 2
const K = 1.2
const B = 0.75
const STOP = new Set('a an and are as at be been but by can did do does for from had has have how if in into is it its may more most no not of on or our other per such than that the their them there these they this to us was we were what when where which who why will with would you your about say says said company companies report annual management'.split(' '))

// "Acquisitions," and "acquisition" are one word; short endings only.
export function stem(word) {
  if (word.length > 5 && word.endsWith('ies')) return `${word.slice(0, -3)}y`
  if (word.length > 6 && word.endsWith('ing')) return word.slice(0, -3)
  if (word.length > 5 && word.endsWith('ed')) return word.slice(0, -2)
  if (word.length > 4 && word.endsWith('es')) return word.slice(0, -2)
  if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1)
  if (word.length > 4 && word.endsWith('e')) return word.slice(0, -1)
  return word
}

export const words = (text) => (String(text).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').match(/[a-z]{2,}|\d{4}/g) ?? []).filter((word) => !STOP.has(word)).map(stem)

const SECTION = /^(?:item \d+[a-z]?\b|part [ivx]+\b|note \d+\b|(?:letter|message) (?:to|from)\b|to our shareholders|management.s discussion|risk factors|risks? (?:and|management)|liquidity|capital (?:allocation|management|resources|expenditures)|outlook|strateg(?:y|ic)\b|our (?:business|strategy|people)|critical accounting|corporate governance|executive compensation|business overview|competition|share repurchases|dividends?$)/i
// "5.2 Retail Segment" or "26. Share Capital", not "15.8 percent compared".
const NUMBERED = /^\d{1,2}(?:\.\d{1,2})*\.? +[A-Z][a-z]/

// A line that heads a section: short, not a sentence nor a table's row.
export function isSection(line) {
  const text = line.trim()
  if (text.length < 4 || text.length > 90 || /[.;,:]$/.test(text) || (text.match(/\d/g) ?? []).length > 6 || /\.{3,}|\d\s*$/.test(text)) return false
  if (SECTION.test(text) || NUMBERED.test(text)) return true
  const letters = text.replace(/[^A-Za-z]/g, '')
  return letters.length >= 8 && letters === letters.toUpperCase() && text.split(/\s+/).length <= 10
}

// A line without its page number: the same on many pages, it is a running
// header or footer, not a section.
const bare = (line) => line.replace(/[^A-Za-z]/g, '').toLowerCase()
const RUNNING = 4
function runningLines(pages) {
  const seen = new Map()
  for (const { text } of pages) {
    for (const key of new Set(String(text).split('\n').filter((line) => line.length <= 120).map(bare))) if (key.length >= 6) seen.set(key, (seen.get(key) ?? 0) + 1)
  }
  return new Set([...seen].filter(([, count]) => count >= RUNNING).map(([key]) => key))
}

// A report's pages in passages of about PASSAGE characters, none across a
// page or a section: { page, section, text }.
export function passages(pages) {
  const out = []
  let section = null
  const running = runningLines(pages)
  for (const { page, text } of pages) {
    let lines = []
    let size = 0
    const flush = () => {
      const joined = lines.join(' ').replace(/\s+/g, ' ').trim()
      if (joined.length >= 40) out.push({ page, section, text: joined })
      lines = []
      size = 0
    }
    for (const line of String(text).split('\n')) {
      if (line.length <= 120 && running.has(bare(line)) && (isSection(line) || /\d/.test(line)) && !/millions|thousands|billions/i.test(line)) continue
      if (isSection(line)) {
        flush()
        section = line.replace(/\s+/g, ' ').trim()
      }
      // A page read as one long line is cut too.
      for (const part of line.match(/.{1,900}(?:\s|$)|.{1,900}/g) ?? []) {
        if (size && size + part.length > PASSAGE) flush()
        lines.push(part)
        size += part.length
      }
    }
    flush()
  }
  return out
}

// reports: [{ id, ..., pages }]. The best passages first, each with its
// report; at most PER_PAGE from one page, so one page does not fill the answer.
export function searchReports(reports, query, { limit = MAX_PASSAGES } = {}) {
  const wanted = [...new Set(words(query))]
  if (!wanted.length) return []
  const all = reports.flatMap((report) => passages(report.pages).map((passage) => ({ ...passage, report, terms: words(`${passage.section ?? ''} ${passage.text}`) })))
  if (!all.length) return []
  const average = all.reduce((sum, passage) => sum + passage.terms.length, 0) / all.length
  const found = new Map(wanted.map((word) => [word, 0]))
  for (const passage of all) {
    passage.counts = new Map()
    for (const term of passage.terms) if (found.has(term)) passage.counts.set(term, (passage.counts.get(term) ?? 0) + 1)
    for (const term of passage.counts.keys()) found.set(term, found.get(term) + 1)
  }
  const scored = all.filter((passage) => passage.counts.size).map((passage) => {
    let score = 0
    for (const [term, count] of passage.counts) {
      const rarity = Math.log(1 + (all.length - found.get(term) + 0.5) / (found.get(term) + 0.5))
      score += rarity * (count * (K + 1)) / (count + K * (1 - B + B * passage.terms.length / average))
    }
    // Rows of figures hold the words of their labels; the figures are known already.
    const digits = (passage.text.match(/\d/g) ?? []).length / passage.text.length
    // The caution about forecasts names every subject and says nothing of it.
    const caution = /forward.looking/i.test(passage.section ?? '')
    return { ...passage, score: score * (passage.counts.size / wanted.length) * (digits > 0.15 ? 0.3 : 1) * (caution ? 0.3 : 1) }
  }).sort((a, b) => b.score - a.score)
  const taken = new Map()
  const best = []
  for (const { report, page, section, text } of scored) {
    const key = `${report.id}:${page}`
    if ((taken.get(key) ?? 0) >= PER_PAGE) continue
    taken.set(key, (taken.get(key) ?? 0) + 1)
    best.push({ report, page, section, text })
    if (best.length >= limit) break
  }
  return best
}
