// Company profile for a stock: its country and website from Wikidata (by ISIN,
// or by ticker on the exchange its Yahoo suffix names) and its sector from
// Nasdaq's company profile (by its US ticker; its site when Wikidata has none).
// A TSX or TSX Venture share Nasdaq does not know takes its sector and site
// from TMX Money. All free and keyless. A listing says nothing of the
// country, so TMX gives none.
// A receipt traded over the counter (Enel's ENLAY) is on neither Wikidata's
// US exchanges nor Nasdaq: the company is found through a listing of the same
// name that Yahoo's search gives (ENEL.MI), with Yahoo's sector.
import { eventSource } from './events.js'
import { fetchJson } from './fetch-json.js'
import { homeExchangeCountry, nameKey, plainName } from './home-listing.js'

// Wikidata asks for a client name that says what is calling.
const AGENT = { 'User-Agent': 'wealthai (self-hosted portfolio tracker)' }

const US = ['Q13677', 'Q82059', 'Q846626', 'Q10593835', 'Q107188457'] // NYSE, Nasdaq, NYSE American, NYSE Arca, Cboe BZX

// Yahoo symbol suffix to Wikidata stock exchange items.
export const EXCHANGES = {
  '': US,
  TO: ['Q818723'], V: ['Q7671764'],
  L: ['Q171240'], IL: ['Q171240'], IR: ['Q144458'],
  PA: ['Q2385849'], AS: ['Q478720'], BR: ['Q1146518'], LS: ['Q2415561'],
  DE: ['Q819468', 'Q151139', 'Q157852'], F: ['Q151139', 'Q157852'],
  SW: ['Q661834'], MI: ['Q936563'], MC: ['Q617426'], VI: ['Q698535'],
  ST: ['Q1019992'], CO: ['Q1019983'], HE: ['Q581755'], OL: ['Q909158'],
  T: ['Q217475'], HK: ['Q496672'], KS: ['Q495364', 'Q495372'], SI: ['Q1515558'],
  AX: ['Q732670'], NZ: ['Q627019'], BO: ['Q638398'], NS: ['Q638740'],
  JO: ['Q627514'], SA: ['Q796297'], MX: ['Q891559']
}

// "BRK-B" is "BRK.B" on Wikidata; "0700.HK" may be "700".
export function listing(symbol) {
  const match = /^(.+?)(?:\.([A-Z]{1,2}))?$/.exec(String(symbol).toUpperCase())
  if (!match) return null
  const exchanges = EXCHANGES[match[2] ?? '']
  if (!exchanges) return null
  const ticker = match[1]
  const tickers = [...new Set([ticker, ticker.replace(/-/g, '.'), ticker.replace(/^0+(?=\d)/, '')])]
  return { ticker, tickers, exchanges, us: !match[2] }
}

const quote = (value) => `"${String(value).replace(/[^A-Z0-9.\-]/gi, '')}"`

export function wikidataQuery(asset) {
  const where = asset.isin
    ? `?item wdt:P946 ${quote(asset.isin)} .`
    : (() => {
        const found = listing(asset.provider_id)
        return `VALUES ?t { ${found.tickers.map(quote).join(' ')} }
  VALUES ?ex { ${found.exchanges.map((id) => `wd:${id}`).join(' ')} }
  ?item p:P414 ?listing . ?listing pq:P249 ?t ; ps:P414 ?ex .
  FILTER NOT EXISTS { ?listing pq:P582 ?ended }`
      })()
  return `SELECT DISTINCT ?item ?countryLabel ?hqCountryLabel ?usTicker ?site WHERE {
  ${where}
  OPTIONAL { ?item wdt:P17 ?country }
  OPTIONAL { ?item wdt:P159/wdt:P17 ?hqCountry }
  OPTIONAL { ?item wdt:P856 ?site }
  OPTIONAL { ?item p:P414 ?us . ?us ps:P414 ?usEx ; pq:P249 ?usTicker .
    VALUES ?usEx { ${US.map((id) => `wd:${id}`).join(' ')} } FILTER NOT EXISTS { ?us pq:P582 ?usEnded } }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en" }
}`
}

// One company or nothing: two companies on the same ticker is a guess.
export function parseWikidata(answer, ticker = null) {
  const rows = answer?.results?.bindings ?? []
  const items = new Set(rows.map((row) => row.item?.value))
  if (items.size !== 1) return { country: null, usTickers: [], website: null }
  const values = (name) => [...new Set(rows.map((row) => row[name]?.value).filter(Boolean))]
  const countries = values('countryLabel')
  const hq = values('hqCountryLabel')
  const usTickers = values('usTicker')
  return {
    country: countries.length === 1 ? countries[0] : hq.length === 1 ? hq[0] : null,
    // The asked-for ticker first; other share classes after it.
    usTickers: usTickers.includes(ticker) ? [ticker, ...usTickers.filter((entry) => entry !== ticker)] : usTickers,
    website: mainHost(values('site'))
  }
}

// A company lists a site per country (apple.com/fr/, apple.com.cn): the host
// most of them share, the shortest on a tie.
export function mainHost(urls) {
  const counts = new Map()
  for (const url of urls) {
    let host
    try {
      host = new URL(url).hostname.toLowerCase().replace(/^www\./, '')
    } catch {
      continue
    }
    counts.set(host, (counts.get(host) ?? 0) + 1)
  }
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)[0]?.[0] ?? null
}

export function parseNasdaq(answer) {
  const value = (name) => {
    const found = answer?.data?.[name]?.value
    return typeof found === 'string' && found.trim() ? found.trim() : null
  }
  const site = value('CompanyUrl')
  return { sector: value('Sector'), website: site ? mainHost([/^https?:\/\//i.test(site) ? site : `https://${site}`]) : null }
}

// An ETF's name starts with its issuer's brand: its site gives the logo. A
// fund has no single country or sector.
const ISSUERS = [
  ['Vanguard', 'vanguard.com'], ['iShares', 'ishares.com'], ['SPDR', 'ssga.com'], ['BMO', 'bmo.com'],
  ['Harvest', 'harvestportfolios.com'], ['Hamilton', 'hamiltonetfs.com'], ['Global X', 'globalx.ca'], ['Horizons', 'globalx.ca'],
  ['Invesco', 'invesco.com'], ['Schwab', 'schwab.com'], ['CI', 'ci.com'], ['TD', 'td.com'], ['RBC', 'rbcgam.com'],
  ['Purpose', 'purposeinvest.com'], ['Evolve', 'evolveetfs.com'], ['Mackenzie', 'mackenzieinvestments.com'],
  ['Fidelity', 'fidelity.com'], ['Franklin', 'franklintempleton.com'], ['Desjardins', 'desjardins.com'],
  ['Xtrackers', 'xtrackers.com'], ['Amundi', 'amundietf.com'], ['WisdomTree', 'wisdomtree.com'], ['ProShares', 'proshares.com'],
  ['Direxion', 'direxion.com'], ['ARK', 'ark-funds.com'], ['JPMorgan', 'jpmorgan.com'], ['Dimensional', 'dimensional.com'],
  ['VanEck', 'vaneck.com'], ['Ninepoint', 'ninepoint.com'], ['Brompton', 'bromptongroup.com'], ['Manulife', 'manulifeim.com']
]

export function issuerSite(name) {
  const text = String(name ?? '').trim()
  return ISSUERS.find(([brand]) => new RegExp(`^${brand.replace(/ /g, '\\s+')}\\b`, 'i').test(text))?.[1] ?? null
}

export function parseTmxProfile(answer) {
  const quote = answer?.data?.getQuoteBySymbol
  const text = (value) => typeof value === 'string' && value.trim() ? value.trim() : null
  const site = text(quote?.website)
  return { sector: text(quote?.sector), website: site ? mainHost([/^https?:\/\//i.test(site) ? site : `https://${site}`]) : null }
}

const yahooSector = (quote) => (typeof quote?.sectorDisp === 'string' && quote.sectorDisp) || (typeof quote?.sector === 'string' && quote.sector) || null

// Yahoo search results -> the stock's own quote, and up to three listings of
// the same name on an exchange Wikidata knows, in Yahoo's order (the home
// listing comes first). Another US ticker is not one: it is the same gap.
export function namesakes(quotes, asset) {
  const key = nameKey(asset.name)
  if (!key) return { own: null, listings: [] }
  const same = (quotes ?? []).filter((quote) => quote?.quoteType === 'EQUITY' && typeof quote.symbol === 'string' && nameKey(quote.longname || quote.shortname) === key)
  const own = same.find((quote) => quote.symbol.toUpperCase() === String(asset.provider_id).toUpperCase()) ?? null
  const listings = same.filter((quote) => quote !== own && quote.symbol.includes('.') && listing(quote.symbol)).slice(0, 3)
  return { own, listings }
}

export function createProfileProvider(fetchImpl = fetch) {
  async function tmx(ticker) {
    const query = `{ getQuoteBySymbol(symbol: ${JSON.stringify(ticker)}, locale: "en") { sector website } }`
    return parseTmxProfile(await fetchJson(fetchImpl, 'TMX Money', 'https://app-money.tmx.com/graphql', { ...AGENT, 'Content-Type': 'application/json' }, { method: 'POST', body: JSON.stringify({ query }) }))
  }

  async function wikidata(asset, ticker) {
    const url = `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(wikidataQuery(asset))}`
    return parseWikidata(await fetchJson(fetchImpl, 'Wikidata', url, { ...AGENT, Accept: 'application/sparql-results+json' }), ticker)
  }

  // The company behind a US ticker Wikidata does not know, through a
  // listing of the same name elsewhere.
  async function namesake(asset) {
    const url = `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(plainName(asset.name))}&quotesCount=15&newsCount=0`
    const { own, listings } = namesakes((await fetchJson(fetchImpl, 'Yahoo Finance', url))?.quotes, asset)
    for (const quote of listings) {
      const company = await wikidata({ provider_id: quote.symbol, isin: null }, null)
      if (company.country) return { ...company, sector: yahooSector(own) ?? yahooSector(quote) }
    }
    // Wikidata knows none of its listings (Yubico): the country of the first
    // home exchange, in Yahoo's order, among them.
    const home = listings.find((quote) => homeExchangeCountry(quote.symbol))
    return { country: home ? homeExchangeCountry(home.symbol) : null, usTickers: [], website: null, sector: yahooSector(own) ?? yahooSector(home ?? listings[0]) }
  }

  async function nasdaq(ticker) {
    const url = `https://api.nasdaq.com/api/company/${encodeURIComponent(ticker)}/company-profile`
    return parseNasdaq(await fetchJson(fetchImpl, 'Nasdaq', url, AGENT))
  }

  // Yahoo stocks only; anything else has no single country or sector.
  async function lookup(asset) {
    if (asset.provider === 'yahoo' && asset.kind === 'etf') return { country: null, sector: null, website: issuerSite(asset.name) }
    const found = listing(asset.provider_id)
    if (asset.provider !== 'yahoo' || asset.kind !== 'stock' || (!found && !asset.isin)) return { country: null, sector: null, website: null }
    let { country, usTickers, website } = await wikidata(asset, found?.ticker ?? null)
    let otherSector = null
    if (found?.us && !asset.isin && asset.name && !country && !website && !usTickers.length) {
      ({ country, usTickers, website, sector: otherSector } = await namesake(asset))
    }
    const tickers = usTickers.length ? usTickers : found?.us ? [found.ticker] : []
    // Nasdaq misses some share classes (BRK.B but not BRK.A); try each.
    let site = website
    for (const ticker of tickers.slice(0, 3)) {
      const profile = await nasdaq(ticker.replace(/-/g, '.')).catch((error) => {
        if (/not found/.test(error.message)) return { sector: null, website: null }
        throw error
      })
      site ??= profile.website
      if (profile.sector) return { country, sector: profile.sector, website: site }
    }
    const where = eventSource(asset)
    if (where?.source === 'tmx') {
      const profile = await tmx(where.ticker)
      return { country, sector: profile.sector, website: site ?? profile.website }
    }
    return { country, sector: otherSector, website: site }
  }

  return { lookup }
}
