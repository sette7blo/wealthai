// Crypto prices from CoinGecko's public API. Without a key it allows about
// a year of daily history and a few requests a minute.
import { fetchJson, isoDate, sourceError } from './fetch-json.js'

const SOURCE = 'CoinGecko'
const MAX_DAYS = 365

export function parseMarketChart(answer) {
  if (!Array.isArray(answer?.prices)) throw sourceError(SOURCE, 'no prices for this coin')
  const byDate = new Map()
  for (const point of answer.prices) {
    if (Array.isArray(point) && Number.isFinite(point[0]) && Number.isFinite(point[1]) && point[1] >= 0) byDate.set(isoDate(point[0]), point[1])
  }
  return [...byDate].map(([date, close]) => ({ date, close })).sort((a, b) => a.date.localeCompare(b.date))
}

export function createCoinGeckoProvider(fetchImpl = fetch, { apiKey = '' } = {}) {
  const headers = apiKey ? { 'x-cg-demo-api-key': apiKey } : {}

  async function search(query) {
    const answer = await fetchJson(fetchImpl, SOURCE, `https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(query)}`, headers)
    return (answer?.coins ?? []).slice(0, 10)
      .filter((coin) => typeof coin?.id === 'string')
      .map((coin) => ({
        provider: 'coingecko',
        providerId: coin.id,
        symbol: String(coin.symbol || coin.id).toUpperCase(),
        name: coin.name || coin.id,
        kind: 'crypto',
        exchange: coin.market_cap_rank ? `#${coin.market_cap_rank}` : ''
      }))
  }

  // A coin is priced in the currency chosen when it is added.
  async function describe(id, currency = 'USD') {
    const answer = await fetchJson(fetchImpl, SOURCE, `https://api.coingecko.com/api/v3/coins/${encodeURIComponent(id)}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false`, headers)
    if (typeof answer?.id !== 'string') throw sourceError(SOURCE, 'no such coin')
    const image = answer.image?.large ?? answer.image?.small ?? null
    return { symbol: String(answer.symbol || id).toUpperCase(), name: answer.name || id, kind: 'crypto', currency, image: typeof image === 'string' ? image : null }
  }

  async function history(asset, from) {
    const days = Math.min(MAX_DAYS, Math.max(1, Math.ceil((Date.now() - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1))
    const url = `https://api.coingecko.com/api/v3/coins/${encodeURIComponent(asset.provider_id)}/market_chart?vs_currency=${encodeURIComponent(asset.currency.toLowerCase())}&days=${days}&interval=daily`
    return parseMarketChart(await fetchJson(fetchImpl, SOURCE, url, headers))
  }

  return { search, describe, history }
}
