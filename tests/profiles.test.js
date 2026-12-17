import assert from 'node:assert/strict'
import test from 'node:test'

import { homeExchangeCountry } from '../src/server/market-data/home-listing.js'
import { createProfileProvider, issuerSite, listing, namesakes, parseNasdaq, parseTmxProfile, parseWikidata, wikidataQuery } from '../src/server/market-data/profiles.js'
import { fakeProviders, withApp } from './helpers/app.js'

const row = (item, values = {}) => ({ item: { value: item }, ...Object.fromEntries(Object.entries(values).map(([key, value]) => [key, { value }])) })

test('a Yahoo symbol names its ticker and exchange', () => {
  assert.deepEqual(listing('AMZN'), { ticker: 'AMZN', tickers: ['AMZN'], exchanges: listing('AMZN').exchanges, us: true })
  assert.deepEqual(listing('SHOP.TO').exchanges, ['Q818723'])
  assert.equal(listing('SHOP.TO').us, false)
  assert.deepEqual(listing('BRK-B').tickers, ['BRK-B', 'BRK.B'])
  assert.deepEqual(listing('0700.HK').tickers, ['0700', '700'])
  assert.equal(listing('X.ZZ'), null)
})

test('the query carries only ticker characters', () => {
  const query = wikidataQuery({ provider_id: 'AMZN"} DROP', isin: null })
  assert.ok(!query.includes('"}'))
  assert.ok(wikidataQuery({ provider_id: 'AMZN', isin: 'US0231351067' }).includes('wdt:P946 "US0231351067"'))
})

test('one company gives its country and US tickers; two give nothing', () => {
  const amazon = { results: { bindings: [row('Q3884', { countryLabel: 'United States', usTicker: 'AMZN' })] } }
  assert.deepEqual(parseWikidata(amazon, 'AMZN'), { country: 'United States', usTickers: ['AMZN'], website: null })
  const berkshire = { results: { bindings: [row('Q1', { countryLabel: 'United States', usTicker: 'BRK.A' }), row('Q1', { countryLabel: 'United States', usTicker: 'BRK.B' })] } }
  assert.deepEqual(parseWikidata(berkshire, 'BRK.B').usTickers, ['BRK.B', 'BRK.A'])
  const two = { results: { bindings: [row('Q1', { countryLabel: 'France' }), row('Q2', { countryLabel: 'Thailand' })] } }
  assert.deepEqual(parseWikidata(two, 'MC'), { country: null, usTickers: [], website: null })
  // Several countries: the headquarters decides.
  const tencent = { results: { bindings: [row('Q1', { countryLabel: 'China', hqCountryLabel: 'China' }), row('Q1', { countryLabel: 'Cayman Islands', hqCountryLabel: 'China' })] } }
  assert.equal(parseWikidata(tencent).country, 'China')
  assert.deepEqual(parseWikidata({}), { country: null, usTickers: [], website: null })
})

test('Nasdaq gives a sector or nothing', () => {
  assert.equal(parseNasdaq({ data: { Sector: { value: 'Consumer Discretionary' } } }).sector, 'Consumer Discretionary')
  assert.equal(parseNasdaq({ data: { Sector: { value: null } } }).sector, null)
  assert.deepEqual(parseNasdaq({ data: null }), { sector: null, website: null })
})

const providers = (options = {}) => fakeProviders({ profiles: { AAPL: { country: "United States", sector: "Technology" } }, ...options })

test('a new stock gets its country and sector; an ETF is not looked up', () => withApp({ providers: providers() }, async ({ ok, server }) => {
  const aapl = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'AAPL' })).asset
  const etf = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'VWCE.DE' })).asset
  await server.refreshMarketData()
  const got = (await ok('GET', `/api/assets/${aapl.id}`)).asset
  assert.equal(got.country, 'United States')
  assert.equal(got.sector, 'Information Technology')
  assert.equal((await ok('GET', `/api/assets/${etf.id}`)).asset.sector, null)
}))

test('a value typed by hand stays, and each stock is looked up once', () => {
  const calls = []
  return withApp({ providers: providers({ calls }) }, async ({ ok, server }) => {
    const aapl = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'AAPL', sector: 'Hardware' })).asset
    await server.refreshMarketData()
    await server.refreshMarketData()
    const got = (await ok('GET', `/api/assets/${aapl.id}`)).asset
    assert.equal(got.sector, 'Hardware')
    assert.equal(got.country, 'United States')
    assert.equal(calls.filter((call) => call.source === 'profile').length, 1)
  })
})

test('a failing profile source is reported and tried again', () => {
  const calls = []
  const fail = new Set(['profile'])
  return withApp({ providers: providers({ calls, fail }) }, async ({ ok, server }) => {
    const aapl = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'AAPL' })).asset
    const status = await server.refreshMarketData()
    assert.ok(status.errors.some((error) => error.symbol === 'AAPL' && /Wikidata/.test(error.message)))
    fail.delete('profile')
    await server.refreshMarketData()
    assert.equal((await ok('GET', `/api/assets/${aapl.id}`)).asset.sector, 'Information Technology')
  })
})

test('an unknown sector from a source is kept and named in the status', () => {
  const fail = new Set(['profile'])
  return withApp({ providers: fakeProviders({ fail, profiles: { AAPL: { country: 'United States', sector: 'Miscellaneous' } } }) }, async ({ ok, server }) => {
    const aapl = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'AAPL' })).asset
    await server.refreshMarketData()
    fail.delete('profile')
    const warn = console.warn
    console.warn = () => {}
    const status = await server.refreshMarketData().finally(() => { console.warn = warn })
    assert.ok(status.errors.some((error) => error.symbol === 'AAPL' && /Unknown sector "Miscellaneous"/.test(error.message)))
    assert.equal((await ok('GET', `/api/assets/${aapl.id}`)).asset.sector, 'Miscellaneous')
  })
})

test('a TSX share Wikidata does not know takes its sector and site from TMX', async () => {
  assert.deepEqual(parseTmxProfile({ data: { getQuoteBySymbol: { sector: 'Consumer Discretionary', website: 'https://www.transat.com' } } }), { sector: 'Consumer Discretionary', website: 'transat.com' })
  assert.deepEqual(parseTmxProfile({ data: { getQuoteBySymbol: { sector: '', website: null } } }), { sector: null, website: null })
  const asked = []
  const fetchImpl = async (url, init) => {
    asked.push(url.includes('wikidata') ? 'wikidata' : url.includes('tmx') ? `tmx ${JSON.parse(init.body).query.match(/symbol: "([^"]+)"/)[1]}` : url)
    const body = url.includes('wikidata') ? { results: { bindings: [] } } : { data: { getQuoteBySymbol: { sector: 'Consumer Discretionary', website: 'https://www.transat.com' } } }
    return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }
  const profile = await createProfileProvider(fetchImpl).lookup({ provider: 'yahoo', kind: 'stock', provider_id: 'TRZ.TO', isin: null })
  assert.deepEqual(profile, { country: null, sector: 'Consumer Discretionary', website: 'transat.com' })
  assert.deepEqual(asked, ['wikidata', 'tmx TRZ'])
})

test('an ETF takes its issuer\'s site from its name, and nothing else', async () => {
  assert.equal(issuerSite('Harvest Diversified High Income Shares ETF - Class A Units'), 'harvestportfolios.com')
  assert.equal(issuerSite('iShares Core S&P 500 ETF'), 'ishares.com')
  assert.equal(issuerSite('Global X  Nasdaq-100 Covered Call ETF'), 'globalx.ca')
  assert.equal(issuerSite('CIBC Balanced ETF'), null)
  assert.equal(issuerSite('ARKK Innovation'), null)
  const fetchImpl = async () => { throw new Error('no lookup for an ETF') }
  assert.deepEqual(await createProfileProvider(fetchImpl).lookup({ provider: 'yahoo', kind: 'etf', provider_id: 'HHIS.TO', name: 'Harvest Diversified High Income Shares ETF' }), { country: null, sector: null, website: 'harvestportfolios.com' })
})

const quote = (symbol, longname, sectorDisp) => ({ symbol, quoteType: 'EQUITY', longname, sectorDisp })
const LEONARDO = [quote('LDO.MI', 'Leonardo S.p.a.', 'Industrials'), quote('FINMY', 'Leonardo S.p.a.', 'Industrials'), quote('FMNB.MU', 'Leonardo SpA', 'Industrials'),
  quote('FINMF', 'Leonardo S.p.a.', 'Industrials'), quote('LDO.VI', 'Leonardo S.p.a.'), quote('0ONG.IL', 'Leonardo S.p.a.'), quote('LDOS', 'Leidos Holdings, Inc.', 'Industrials')]

test('an OTC receipt\'s namesakes: same letters, an exchange Wikidata knows, Yahoo\'s order', () => {
  const { own, listings } = namesakes(LEONARDO, { provider_id: 'FINMY', name: 'Leonardo S.p.a.' })
  assert.equal(own.symbol, 'FINMY')
  // FINMF is another US ticker; FMNB.MU's exchange is not in the table; LDOS is another company.
  assert.deepEqual(listings.map((entry) => entry.symbol), ['LDO.MI', 'LDO.VI', '0ONG.IL'])
  assert.deepEqual(namesakes(LEONARDO, { provider_id: 'XYZ', name: 'Other Company' }), { own: null, listings: [] })
})

test('a US ticker Wikidata does not know is found through its home listing', async () => {
  const asked = []
  const fetchImpl = async (url) => {
    const query = url.includes('wikidata') ? decodeURIComponent(url.split('query=')[1]) : ''
    asked.push(url.includes('wikidata') ? `wikidata ${query.match(/VALUES \?t \{ "([^"]+)"/)?.[1]}` : url.includes('search') ? 'yahoo search' : url.includes('nasdaq') ? 'nasdaq' : url)
    const body = url.includes('search')
      ? { quotes: LEONARDO }
      : url.includes('wikidata')
        ? { results: { bindings: query.includes('"LDO"') ? [row('Q1', { countryLabel: 'Italy', site: 'https://www.leonardo.com/' })] : [] } }
        : { data: null, status: { bCodeMessage: [{ errorMessage: 'Symbol not exists.' }] } }
    return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }
  const profile = await createProfileProvider(fetchImpl).lookup({ provider: 'yahoo', kind: 'stock', provider_id: 'FINMY', isin: null, name: 'Leonardo S.p.a.' })
  assert.deepEqual(profile, { country: 'Italy', sector: 'Industrials', website: 'leonardo.com' })
  assert.deepEqual(asked.slice(0, 3), ['wikidata FINMY', 'yahoo search', 'wikidata LDO'])
})

test('a US ticker whose listings Wikidata does not know takes its home exchange\'s country', async () => {
  const YUBICO = [quote('YUBICO.ST', 'Yubico AB (publ)', 'Technology'), quote('YUBCF', 'Yubico AB (publ)'), quote('YUBICS.XC', 'Yubico AB (publ)'), quote('0FE.F', 'Yubico AB (publ)')]
  const fetchImpl = async (url) => {
    const body = url.includes('search') ? { quotes: YUBICO } : url.includes('wikidata') ? { results: { bindings: [] } } : { data: null, status: { bCodeMessage: [{ errorMessage: 'Symbol not exists.' }] } }
    return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }
  const profile = await createProfileProvider(fetchImpl).lookup({ provider: 'yahoo', kind: 'stock', provider_id: 'YUBCF', isin: null, name: 'Yubico AB (publ)' })
  assert.deepEqual(profile, { country: 'Sweden', sector: 'Technology', website: null })
  // Frankfurt lists everyone's shares; London and Hong Kong belong to two countries.
  assert.equal(homeExchangeCountry('0FE.F'), null)
  assert.equal(homeExchangeCountry('SAP.DE'), null)
  assert.equal(homeExchangeCountry('BP.L'), null)
  assert.equal(homeExchangeCountry('LDO.MI'), 'Italy')
  assert.equal(homeExchangeCountry('YUBCF'), null)
})

test('a US stock Wikidata knows makes no search', async () => {
  const asked = []
  const fetchImpl = async (url) => {
    asked.push(url.includes('search') ? 'search' : 'other')
    const body = url.includes('wikidata') ? { results: { bindings: [row('Q2', { countryLabel: 'United States', usTicker: 'AAPL' })] } } : { data: { CompanyDescription: { value: '' }, Sector: { value: 'Technology' } } }
    return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }
  await createProfileProvider(fetchImpl).lookup({ provider: 'yahoo', kind: 'stock', provider_id: 'AAPL', isin: null, name: 'Apple Inc.' })
  assert.ok(!asked.includes('search'))
})
