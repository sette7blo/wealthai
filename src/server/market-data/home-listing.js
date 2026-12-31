// A US-listed receipt for a foreign company's shares (an ADR: Toyota's TM,
// Lenovo's LNVGY) has gaps Yahoo fills only for the company's home listing:
// dividends (TM's stop in March 2025, Tokyo's do not) and a share count.
// The home listing is found by name on an exchange of the company's country;
// one receipt stands for a fixed number of home shares, the ratio of the two
// prices in dollars. instruction.md 6.
import { fetchJson } from './fetch-json.js'
import { parseChart } from './yahoo.js'

const SOURCE = 'Yahoo Finance'

// Yahoo's suffixes for each country's main exchanges.
const SUFFIXES = {
  Australia: ['AX'], Austria: ['VI'], Belgium: ['BR'], Brazil: ['SA'], Canada: ['TO', 'V'], Chile: ['SN'],
  China: ['HK', 'SS', 'SZ'], Denmark: ['CO'], Finland: ['HE'], France: ['PA'], Germany: ['DE', 'F'],
  'Hong Kong': ['HK'], India: ['NS', 'BO'], Indonesia: ['JK'], Ireland: ['IR', 'L'], Israel: ['TA'],
  Italy: ['MI'], Japan: ['T'], Mexico: ['MX'], Netherlands: ['AS'], 'New Zealand': ['NZ'], Norway: ['OL'],
  Portugal: ['LS'], Singapore: ['SI'], 'South Africa': ['JO'], 'South Korea': ['KS', 'KQ'], Spain: ['MC'],
  Sweden: ['ST'], Switzerland: ['SW'], Taiwan: ['TW', 'TWO'], Thailand: ['BK'], 'United Kingdom': ['L']
}

// A home exchange's country by its Yahoo suffix: only suffixes of one
// country, and not Frankfurt or Xetra, which list companies from everywhere.
const CROSS_LISTING = new Set(['F', 'DE'])
export function homeExchangeCountry(symbol) {
  const suffix = String(symbol ?? '').split('.')[1]
  if (!suffix || CROSS_LISTING.has(suffix)) return null
  const countries = Object.keys(SUFFIXES).filter((country) => SUFFIXES[country].includes(suffix))
  return countries.length === 1 ? countries[0] : null
}

// A name without its accents: Yahoo's search finds "Diseno", not "Diseño".
const LETTERS = { ø: 'o', Ø: 'O', æ: 'ae', Æ: 'AE', œ: 'oe', Œ: 'OE', ł: 'l', Ł: 'L', ß: 'ss', đ: 'd', Đ: 'D' }
export const plainName = (name) => String(name ?? '').normalize('NFD').replace(/\p{M}/gu, '').replace(/[øØæÆœŒłŁßđĐ]/g, (letter) => LETTERS[letter])

// A company's name by its letters and digits: "Leonardo SpA" is "Leonardo S.p.a.".
export const nameKey = (name) => plainName(name).toLowerCase().replace(/[^a-z0-9]/g, '')

// The name without its legal form: with ", S.A." Yahoo leaves listings out.
const LEGAL_FORM = /[\s,]+(s\.?\s?a\.?|s\.?\s?p\.?\s?a\.?|a\.?\s?g\.?|s\.?\s?e\.?|n\.?\s?v\.?|a\/s|a\.?s\.?a\.?|ab|oyj|plc|ltd\.?|limited|inc\.?|corp\.?|corporation)(\s*\(publ\))?$/i
const withoutLegalForm = (name) => plainName(name).trim().replace(LEGAL_FORM, '') || plainName(name)

// The receipt's price over the home price, in dollars, to a whole number of
// shares per receipt (or receipts per share) within 5%; else null.
export function receiptRatio(receiptPrice, homePriceUsd) {
  if (!(receiptPrice > 0) || !(homePriceUsd > 0)) return null
  const raw = receiptPrice / homePriceUsd
  const whole = Math.round(raw)
  if (whole >= 1 && Math.abs(raw / whole - 1) <= 0.05) return whole
  const part = Math.round(1 / raw)
  if (part >= 2 && Math.abs(raw * part - 1) <= 0.05) return 1 / part
  return null
}

// The ratios to a company's listings abroad -> the one they agree on, or null.
// A listing at the receipt's own price may be the receipt again (Stuttgart
// has Inditex's), so it says nothing; at least two others must agree.
export function agreedRatio(ratios) {
  const others = ratios.filter((ratio) => ratio && ratio !== 1)
  return others.length >= 2 && others.every((ratio) => ratio === others[0]) ? others[0] : null
}

// Search results -> the home listing's symbol, or null.
export function pickHomeListing(quotes, name, country) {
  const suffixes = SUFFIXES[country]
  if (!suffixes) return null
  const key = nameKey(name)
  const home = (quotes ?? []).find((quote) => quote?.quoteType === 'EQUITY' && typeof quote.symbol === 'string' &&
    suffixes.includes(quote.symbol.split('.')[1]) && nameKey(quote.longname || quote.shortname) === key)
  return home?.symbol ?? null
}

// A US listing (no exchange suffix) of a company based elsewhere.
export const isForeignReceipt = (asset) => asset.kind === 'stock' && asset.provider === 'yahoo' &&
  !String(asset.provider_id ?? '').includes('.') && Boolean(SUFFIXES[asset.country])

// A US listing whose company may be foreign: its country is not known, or is not the US.
const mayBeReceipt = (asset) => asset.kind === 'stock' && asset.provider === 'yahoo' &&
  !String(asset.provider_id ?? '').includes('.') && asset.country !== 'United States'
const MAX_LISTINGS = 6
// Exchanges that trade a foreign company's ordinary shares: Germany's floors,
// Cboe Europe and Europe's main markets. Not Toronto's Cboe, São Paulo, Buenos
// Aires or Bangkok, whose listings are receipts with ratios of their own.
const ORDINARY = new Set(['DE', 'F', 'SG', 'HM', 'HA', 'MU', 'DU', 'BE', 'XC', 'L', 'PA', 'AS', 'BR', 'LS', 'MI', 'MC', 'SW', 'VI', 'ST', 'CO', 'HE', 'OL'])

export function createHomeListingProvider(fetchImpl = fetch) {
  const json = (url) => fetchJson(fetchImpl, SOURCE, url)
  const chart = async (symbol, days) => {
    const end = Math.floor(Date.now() / 1000) + 86_400
    return parseChart(await json(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?period1=${end - days * 86_400}&period2=${end}&interval=1d&events=div`))
  }
  const lastClose = (answer) => answer.closes.at(-1)?.close ?? null

  async function ordinaryShares(symbol) {
    const end = Math.floor(Date.now() / 1000) + 86_400
    const answer = await json(`https://query1.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/${encodeURIComponent(symbol)}?type=annualOrdinarySharesNumber&period1=${end - 3 * 366 * 86_400}&period2=${end}`)
    const points = (answer?.timeseries?.result?.[0]?.annualOrdinarySharesNumber ?? []).filter((point) => Number.isFinite(point?.reportedValue?.raw) && point.reportedValue.raw > 0)
    return points.sort((a, b) => String(a.asOfDate).localeCompare(String(b.asOfDate))).at(-1)?.reportedValue.raw ?? null
  }

  // { symbol, ratio, shares (receipts), dividends: [{ exDate, amount, currency }] per receipt, in the
  // home currency } or null when the home listing or the ratio is not found.
  async function lookup(asset) {
    if (!isForeignReceipt(asset)) return null
    const found = await json(`https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(plainName(asset.name))}&quotesCount=15&newsCount=0`)
    const symbol = pickHomeListing(found?.quotes, asset.name, asset.country)
    if (!symbol) return null
    const [home, receipt] = [await chart(symbol, 5 * 366), await chart(asset.provider_id, 7)]
    if (!home.currency) return null
    const rate = home.currency === 'USD' ? 1 : lastClose(await chart(`${home.currency}USD=X`, 7))
    const ratio = receiptRatio(lastClose(receipt), rate ? lastClose(home) * rate : null)
    if (!ratio) return null
    const ordinary = await ordinaryShares(symbol).catch(() => null)
    return {
      symbol,
      ratio,
      shares: ordinary ? Math.round(ordinary / ratio) : null,
      dividends: home.dividends.map((row) => ({ exDate: row.exDate, amount: row.amount * ratio, currency: row.currency }))
    }
  }

  // { ratio, shares (receipts) } from the company's other listings when its
  // home listing is not found (Yahoo's search leaves out Inditex's in Madrid),
  // or null. The count is the company's ordinary shares, which Yahoo gives
  // for the receipt too.
  async function shareCount(asset) {
    if (!mayBeReceipt(asset)) return null
    const key = nameKey(asset.name)
    if (!key) return null
    const found = await json(`https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(withoutLegalForm(asset.name))}&quotesCount=15&newsCount=0`)
    const listings = (found?.quotes ?? []).filter((quote) => quote?.quoteType === 'EQUITY' && ORDINARY.has(String(quote.symbol ?? '').split('.')[1]) &&
      nameKey(quote.longname || quote.shortname) === key).slice(0, MAX_LISTINGS)
    if (listings.length < 2) return null
    const receiptPrice = lastClose(await chart(asset.provider_id, 7))
    const rates = new Map([['USD', 1]])
    const ratios = []
    for (const { symbol } of listings) {
      const other = await chart(symbol, 7).catch(() => null)
      const price = other?.currency ? lastClose(other) : null
      if (!price) continue
      if (!rates.has(other.currency)) rates.set(other.currency, lastClose(await chart(`${other.currency}USD=X`, 7)))
      ratios.push(receiptRatio(receiptPrice, price * rates.get(other.currency)))
    }
    const ratio = agreedRatio(ratios)
    const ordinary = ratio ? await ordinaryShares(asset.provider_id) : null
    return ordinary ? { ratio, shares: Math.round(ordinary / ratio) } : null
  }

  return { lookup, shareCount }
}

// Home dividends converted to the receipt's currency at the ex-date, for the
// ex-dates without a receipt dividend within 20 days.
const NEAR_MS = 20 * 86_400_000
export function missingDividends(homeDividends, known, convert, currency) {
  return homeDividends
    .filter((row) => !known.some((date) => Math.abs(Date.parse(date) - Date.parse(row.exDate)) <= NEAR_MS))
    .map((row) => ({ exDate: row.exDate, amount: convert(row.amount, row.currency, currency, row.exDate), currency }))
    .filter((row) => Number.isFinite(row.amount) && row.amount > 0)
}
