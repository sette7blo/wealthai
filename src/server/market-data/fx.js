// Converts between currencies with ECB rates stored per day. A day without a
// rate (weekend, holiday, today before publication) uses the last earlier
// one; a day before the first stored rate uses the first. Pure.

function lastAtOrBefore(series, date) {
  let low = 0
  let high = series.length - 1
  let found = -1
  while (low <= high) {
    const middle = (low + high) >> 1
    if (series[middle][0] <= date) {
      found = middle
      low = middle + 1
    } else {
      high = middle - 1
    }
  }
  return series[found === -1 ? 0 : found][1]
}

// rows: [{ currency, date, per_eur }] in any order.
export function createFxTable(rows) {
  const byCurrency = new Map()
  for (const row of rows) {
    if (!byCurrency.has(row.currency)) byCurrency.set(row.currency, [])
    byCurrency.get(row.currency).push([row.date, Number(row.per_eur)])
  }
  for (const series of byCurrency.values()) series.sort((a, b) => a[0].localeCompare(b[0]))

  function perEur(currency, date) {
    if (currency === 'EUR') return 1
    const series = byCurrency.get(currency)
    if (!series?.length) return null
    return lastAtOrBefore(series, date ?? '9999-12-31')
  }

  // null when either currency has no rate: the caller shows the value as unknown.
  function rate(from, to, date) {
    if (from === to) return 1
    const fromRate = perEur(from, date)
    const toRate = perEur(to, date)
    return fromRate && toRate ? toRate / fromRate : null
  }

  function convert(amount, from, to, date) {
    const factor = rate(from, to, date)
    return factor === null ? null : amount * factor
  }

  const has = (currency) => currency === 'EUR' || byCurrency.has(currency)

  return { rate, convert, has, currencies: () => ['EUR', ...byCurrency.keys()].sort() }
}
