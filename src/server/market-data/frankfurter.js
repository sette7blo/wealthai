// ECB reference rates through the Frankfurter API: one euro in each currency,
// on working days. A weekend or holiday uses the last earlier rate.
import { fetchJson, sourceError } from './fetch-json.js'

const SOURCE = 'Frankfurter (ECB rates)'

export function parseSeries(answer) {
  const rates = answer?.rates
  if (!rates || typeof rates !== 'object') throw sourceError(SOURCE, 'no rates')
  const rows = []
  for (const [date, perDay] of Object.entries(rates)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !perDay || typeof perDay !== 'object') continue
    for (const [currency, perEur] of Object.entries(perDay)) {
      if (/^[A-Z]{3}$/.test(currency) && Number.isFinite(perEur) && perEur > 0) rows.push({ currency, date, perEur })
    }
  }
  return rows
}

export function createFrankfurterProvider(fetchImpl = fetch) {
  async function series(from) {
    return parseSeries(await fetchJson(fetchImpl, SOURCE, `https://api.frankfurter.dev/v1/${from}..?base=EUR`))
  }
  return { series }
}
