// Whether the owner's value per share needs checking, and why: the company
// reported since it was set or last confirmed, a fiscal year ended since, or
// it is more than a year old. Null when it does not. instruction.md 9.10. Pure.
// valuedOn: the day it was set or confirmed; results: the days of the
// company's results, estimated ones left out; years: fiscal year ends.
const YEAR_DAYS = 365

export function valueReview({ valuedOn, results = [], years = [], today }) {
  if (!valuedOn) return null
  const latest = (dates) => dates.filter((date) => date > valuedOn && date < today).sort().at(-1) ?? null
  // From the day after: results often come after the market closes.
  const reported = latest(results)
  if (reported) return { reason: 'results', date: reported, valuedOn }
  const ended = latest(years)
  if (ended) return { reason: 'year', date: ended, valuedOn }
  return (Date.parse(today) - Date.parse(valuedOn)) / 86_400_000 > YEAR_DAYS ? { reason: 'age', date: null, valuedOn } : null
}

// The price test passes or fails as before, but says its value is old.
export function markValueTest(list, review) {
  if (!list || !review) return list
  return { stages: list.stages.map((stage) => ({ ...stage, tests: stage.tests.map((test) => (test.key === 'belowValue' && test.passed !== null ? { ...test, review: true } : test)) })) }
}
