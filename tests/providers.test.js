import assert from 'node:assert/strict'
import test from 'node:test'

import { fetchJson } from '../src/server/market-data/fetch-json.js'
import { createYahooProvider, parseChart, quoteCurrency, torontoSpelling, yahooKind } from '../src/server/market-data/yahoo.js'
import { createCoinGeckoProvider, parseMarketChart } from '../src/server/market-data/coingecko.js'
import { parseSeries } from '../src/server/market-data/frankfurter.js'

const day = (date) => Date.parse(`${date}T12:00:00Z`) / 1000

test('a Yahoo chart gives daily closes, skips gaps and adds the latest trade', () => {
  const parsed = parseChart({ chart: { result: [{
    meta: { currency: 'eur', longName: 'Vanguard FTSE All-World', instrumentType: 'ETF', regularMarketPrice: 166.04, regularMarketTime: day('2026-12-08') },
    timestamp: [day('2026-12-04'), day('2026-12-05'), day('2026-12-07')],
    indicators: { quote: [{ close: [160, null, 165] }] }
  }] } })
  assert.equal(parsed.currency, 'EUR')
  assert.equal(parsed.kind, 'etf')
  assert.deepEqual(parsed.closes, [{ date: '2026-12-04', close: 160 }, { date: '2026-12-07', close: 165 }, { date: '2026-12-08', close: 166.04 }])
})

test('prices quoted in pence or cents are kept in the main currency', () => {
  const parsed = parseChart({ chart: { result: [{
    meta: { currency: 'GBp', instrumentType: 'EQUITY' },
    timestamp: [day('2026-12-07')],
    indicators: { quote: [{ close: [1250] }] }
  }] } })
  assert.equal(parsed.currency, 'GBP')
  assert.deepEqual(parsed.closes, [{ date: '2026-12-07', close: 12.5 }])
  assert.deepEqual(quoteCurrency('ZAc'), { currency: 'ZAR', divisor: 100 })
  assert.deepEqual(quoteCurrency('usd'), { currency: 'USD', divisor: 1 })
})

test('a Yahoo error answer names the problem', () => {
  assert.throws(() => parseChart({ chart: { result: null, error: { description: 'No data found, symbol may be delisted' } } }), /Yahoo Finance: No data found/)
  assert.equal(yahooKind('MUTUALFUND'), 'fund')
  assert.equal(yahooKind('WARRANT'), 'other')
})

test('Yahoo search keeps only Yahoo symbols and sends a browser agent', async () => {
  let seen
  const provider = createYahooProvider(async (url, options) => {
    seen = { url, options }
    return new Response(JSON.stringify({ quotes: [
      { symbol: 'VWCE.DE', longname: 'Vanguard FTSE All-World', quoteType: 'ETF', exchDisp: 'XETRA', isYahooFinance: true },
      { symbol: 'X', isYahooFinance: false },
      { name: 'no symbol' }
    ] }))
  })
  const results = await provider.search('vanguard all')
  assert.match(seen.url, /q=vanguard%20all/)
  assert.match(seen.options.headers['User-Agent'], /Mozilla/)
  assert.deepEqual(results, [{ provider: 'yahoo', providerId: 'VWCE.DE', symbol: 'VWCE.DE', name: 'Vanguard FTSE All-World', kind: 'etf', exchange: 'XETRA' }])
})

test('a Toronto class share typed with a dot also finds its Yahoo spelling, first', async () => {
  assert.equal(torontoSpelling('BBD.B'), 'BBD-B.TO')
  assert.equal(torontoSpelling('rci.b'), 'RCI-B.TO')
  assert.equal(torontoSpelling('BBD-B.TO'), null)
  assert.equal(torontoSpelling('VWCE.DE'), null)
  const asked = []
  const provider = createYahooProvider(async (url) => {
    const q = decodeURIComponent(/q=([^&]*)/.exec(url)[1])
    asked.push(q)
    const quotes = q === 'BBD-B.TO'
      ? [{ symbol: 'BBD-B.TO', longname: 'Bombardier Inc.', quoteType: 'EQUITY', exchDisp: 'Toronto' }]
      : [{ symbol: 'BBD.BA', longname: 'Banco Bradesco S.A.', quoteType: 'EQUITY', exchDisp: 'Buenos Aires' }, { symbol: 'BBD-B.TO', longname: 'Bombardier Inc.', quoteType: 'EQUITY', exchDisp: 'Toronto' }]
    return new Response(JSON.stringify({ quotes }))
  })
  const results = await provider.search('BBD.B')
  assert.deepEqual(asked.sort(), ['BBD-B.TO', 'BBD.B'])
  assert.deepEqual(results.map((result) => result.providerId), ['BBD-B.TO', 'BBD.BA'])
})

test('CoinGecko keeps the last price of each day and sends the key when set', async () => {
  assert.deepEqual(parseMarketChart({ prices: [[Date.parse('2026-12-07T00:00:00Z'), 40], [Date.parse('2026-12-07T20:00:00Z'), 41], [Date.parse('2026-12-08T00:00:00Z'), 42], ['bad', 1]] }), [
    { date: '2026-12-07', close: 41 }, { date: '2026-12-08', close: 42 }
  ])
  let seen
  const provider = createCoinGeckoProvider(async (url, options) => {
    seen = { url, options }
    return new Response(JSON.stringify({ prices: [] }))
  }, { apiKey: 'demo' })
  await provider.history({ provider_id: 'bitcoin', currency: 'EUR' }, '2020-01-01')
  assert.match(seen.url, /coins\/bitcoin\/market_chart\?vs_currency=eur&days=365&interval=daily/)
  assert.equal(seen.options.headers['x-cg-demo-api-key'], 'demo')
})

test('Frankfurter series become one row per currency and day', () => {
  assert.deepEqual(parseSeries({ rates: { '2026-12-07': { USD: 1.09, GBP: 0.83, bad: 1 }, junk: {} } }), [
    { currency: 'USD', date: '2026-12-07', perEur: 1.09 },
    { currency: 'GBP', date: '2026-12-07', perEur: 0.83 }
  ])
  assert.throws(() => parseSeries({}), /no rates/)
})

test('source failures become 502 errors that say what went wrong', async () => {
  const fail = (status) => async () => new Response('{}', { status })
  await assert.rejects(fetchJson(fail(429), 'CoinGecko', 'https://x'), { statusCode: 502, message: 'CoinGecko: too many requests, try again later' })
  await assert.rejects(fetchJson(fail(404), 'CoinGecko', 'https://x'), { message: 'CoinGecko: not found' })
  await assert.rejects(fetchJson(async () => { throw new TypeError('fetch failed') }, 'Yahoo Finance', 'https://x'), { message: 'Yahoo Finance: could not be reached' })
  await assert.rejects(fetchJson(async () => new Response('<html>'), 'Yahoo Finance', 'https://x'), { message: 'Yahoo Finance: sent an unreadable answer' })
})
