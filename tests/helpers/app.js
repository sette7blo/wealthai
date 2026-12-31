// Starts the real app on a free port with fake market-data sources, so tests
// cover the routes and wiring without touching the network.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { createApp } from '../../src/server/app.js'
import { loadConfig } from '../../src/server/config/config.js'
import { openDatabase } from '../../src/server/db/connection.js'
import { parseTmxEtf } from '../../src/server/market-data/etf-splits.js'
import { announcementSymbol, cleanAnnouncements } from '../../src/server/market-data/announcements.js'

export function quiet(run) {
  const log = console.log
  console.log = () => {}
  try {
    return run()
  } finally {
    console.log = log
  }
}

// closes: { 'VWCE.DE': [{ date, close }] }; rates: [{ currency, date, perEur }];
// profiles: { AAPL: { country, sector, website } }; dividends (Yahoo history):
// { AAPL: [{ exDate, amount, currency }] }; events (exchanges):
// { AAPL: { dividends: [{ exDate, payDate, amount, currency }], earnings: [date] } };
// earningsDays: { '2026-12-10': ['AAPL'] }; financials: { AAPL: { source, currency, years, current } }
export const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52])
// etfs: TMX's getETFs entries by ticker: { VFV: { sectors: [{ name, percent }], regions } }
// homes: an ADR's home listing: { TM: { symbol, ratio, shares, dividends } }
// bond: the 10-year Treasury yield { date, value }; without it, no provider.
// news: TMX's news items by symbol as TMX writes it: { DOL: [{ headline, datetime, source, newsid }] }
export function fakeProviders({ closes = {}, rates = [], profiles = {}, dividends = {}, events = {}, earningsDays = {}, earningsDates = {}, financials = {}, etfs = {}, homes = {}, bond = null, news = {}, fail = new Set(), calls = [] } = {}) {
  const listing = {
    'VWCE.DE': { name: 'Vanguard FTSE All-World', kind: 'etf', currency: 'EUR' },
    AAPL: { name: 'Apple Inc.', kind: 'stock', currency: 'USD' },
    TM: { name: 'Toyota Motor Corporation', kind: 'stock', currency: 'USD' },
    'MFC.TO': { name: 'Manulife Financial', kind: 'stock', currency: 'CAD' },
    'VFV.TO': { name: 'Vanguard S&P 500 Index ETF', kind: 'etf', currency: 'CAD' },
    'HHIS.TO': { name: 'Harvest Diversified High Income Shares ETF', kind: 'etf', currency: 'CAD' },
    bitcoin: { symbol: 'BTC', name: 'Bitcoin', kind: 'crypto' }
  }
  const history = (name) => async (asset, from) => {
    calls.push({ source: name, id: asset.provider_id, from })
    if (fail.has(asset.provider_id)) throw Object.assign(new Error(`${name}: not found`), { statusCode: 502 })
    const rows = closes[asset.provider_id] ?? []
    return name === 'yahoo' && dividends[asset.provider_id] ? { closes: rows, dividends: dividends[asset.provider_id] } : rows
  }
  return {
    yahoo: {
      search: async (query) => Object.entries(listing).filter(([id]) => id !== 'bitcoin' && id.toLowerCase().includes(query.toLowerCase()))
        .map(([id, entry]) => ({ provider: 'yahoo', providerId: id, symbol: id, name: entry.name, kind: entry.kind, exchange: 'X' })),
      describe: async (id) => {
        const entry = listing[id]
        if (!entry || id === 'bitcoin') throw Object.assign(new Error('Yahoo Finance: not found'), { statusCode: 502 })
        return { symbol: id, ...entry }
      },
      history: history('yahoo')
    },
    coingecko: {
      search: async () => [{ provider: 'coingecko', providerId: 'bitcoin', symbol: 'BTC', name: 'Bitcoin', kind: 'crypto', exchange: '#1' }],
      describe: async (id, currency) => ({ ...listing[id], currency }),
      history: history('coingecko')
    },
    profile: {
      lookup: async (asset) => {
        calls.push({ source: 'profile', id: asset.provider_id })
        if (fail.has('profile')) throw Object.assign(new Error('Wikidata: could not be reached'), { statusCode: 502 })
        return profiles[asset.provider_id] ?? { country: null, sector: null }
      }
    },
    logo: {
      // Any website or coin has a logo; 'none.example' has none.
      logo: async (asset) => {
        calls.push({ source: 'logo', id: asset.provider_id, website: asset.website })
        if (fail.has('logo')) throw Object.assign(new Error('Site icons: could not be reached'), { statusCode: 502 })
        return asset.website === 'none.example' ? null : { mime: 'image/png', data: PNG }
      }
    },
    financials: {
      lookup: async (asset) => {
        calls.push({ source: 'financials', id: asset.provider_id })
        if (fail.has('financials')) throw Object.assign(new Error('Nasdaq: could not be reached'), { statusCode: 502 })
        return financials[asset.provider_id] ?? null
      }
    },
    homeListing: {
      lookup: async (asset) => {
        calls.push({ source: 'home', id: asset.provider_id })
        if (fail.has('home')) throw Object.assign(new Error('Yahoo Finance: too many requests'), { statusCode: 502 })
        return homes[asset.provider_id] ?? null
      }
    },
    events: {
      lookup: async (asset) => {
        calls.push({ source: 'events', id: asset.provider_id })
        if (fail.has('events')) throw Object.assign(new Error('TMX Money: could not be reached'), { statusCode: 502 })
        return events[asset.provider_id] ?? { dividends: [], earnings: [] }
      },
      earningsDay: async (date) => {
        calls.push({ source: 'earnings', date })
        return earningsDays[date] ?? []
      },
      earningsDate: async (ticker) => {
        calls.push({ source: 'earningsDate', id: ticker })
        return earningsDates[ticker] ?? null
      }
    },
    etfSplits: {
      all: async () => {
        calls.push({ source: 'etf-splits' })
        if (fail.has('etf-splits')) throw Object.assign(new Error('TMX Money: could not be reached'), { statusCode: 502 })
        return new Map(Object.entries(etfs).map(([ticker, entry]) => [ticker, parseTmxEtf(entry)]).filter(([, split]) => split))
      }
    },
    announcements: {
      latest: async (asset) => {
        calls.push({ source: 'announcements', symbol: asset.provider_id })
        if (fail.has('announcements')) throw Object.assign(new Error('TMX Money: could not be reached'), { statusCode: 502 })
        const where = announcementSymbol(asset)
        return where ? cleanAnnouncements(news[where.symbol] ?? [], { ...where, name: asset.name }) : null
      }
    },
    ...(bond ? { bondYield: { latest: async () => {
      calls.push({ source: 'bond' })
      if (fail.has('bond')) throw Object.assign(new Error('Yahoo Finance: too many requests'), { statusCode: 502 })
      return bond
    } } } : {}),
    fx: {
      series: async (from) => {
        calls.push({ source: 'fx', from })
        if (fail.has('fx')) throw Object.assign(new Error('Frankfurter (ECB rates): could not be reached'), { statusCode: 502 })
        return rates
      }
    }
  }
}

export async function startApp({ providers = fakeProviders(), env = {}, today = () => '2026-12-08', aiFetch, documentFetch, now } = {}) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'wealthai-test-'))
  const db = quiet(() => openDatabase(path.join(directory, 'wealthai.db')))
  const config = loadConfig({ WEALTHAI_DATA_DIR: directory, ...env })
  const server = createApp({ config, db, clientDist: path.join(directory, 'missing'), providers, today, pauseMs: 0, ...(aiFetch ? { aiFetch } : {}), ...(documentFetch ? { documentFetch } : {}), ...(now ? { now } : {}) })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}`

  async function api(method, pathname, body, headers = {}) {
    const response = await fetch(`${base}${pathname}`, {
      method,
      headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body)
    })
    const text = await response.text()
    let json = null
    try { json = text ? JSON.parse(text) : null } catch { json = null }
    return { status: response.status, json, headers: response.headers }
  }

  async function ok(method, pathname, body) {
    const result = await api(method, pathname, body)
    if (result.status >= 400) throw new Error(`${method} ${pathname} -> ${result.status} ${JSON.stringify(result.json)}`)
    return result.json
  }

  async function close() {
    await new Promise((resolve) => server.close(resolve))
    db.close()
    fs.rmSync(directory, { recursive: true, force: true })
  }

  return { api, ok, base, db, server, directory, close }
}

export async function withApp(options, run) {
  if (typeof options === 'function') return withApp({}, options)
  const app = await startApp(options)
  try {
    return await run(app)
  } finally {
    await app.close()
  }
}
