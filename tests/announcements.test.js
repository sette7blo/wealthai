import { test } from 'node:test'
import assert from 'node:assert/strict'

import { announcementSymbol, cleanAnnouncements, companyWord, plainHeadline } from '../src/server/market-data/announcements.js'
import { fakeProviders, withApp } from './helpers/app.js'

const stock = (providerId, name = 'X') => ({ provider: 'yahoo', kind: 'stock', provider_id: providerId, name })
const item = (headline, datetime, source = 'PR Newswire via QuoteMedia', newsid = Math.round(Math.random() * 1e12)) => ({ headline, datetime, source, newsid })

test('the symbol is TMX\'s: Toronto as written, US with :US, nothing else', () => {
  assert.deepEqual(announcementSymbol(stock('DOL.TO')), { symbol: 'DOL', us: false })
  assert.deepEqual(announcementSymbol(stock('BBD-B.TO')), { symbol: 'BBD.B', us: false })
  assert.deepEqual(announcementSymbol(stock('BRK-B')), { symbol: 'BRK.B:US', us: true })
  assert.deepEqual(announcementSymbol(stock('TM')), { symbol: 'TM:US', us: true })
  assert.equal(announcementSymbol(stock('VWCE.DE')), null)
  assert.equal(announcementSymbol({ ...stock('XEQT.TO'), kind: 'etf' }), null)
  assert.equal(announcementSymbol({ provider: 'coingecko', kind: 'crypto', provider_id: 'bitcoin' }), null)
})

test('the company word skips what does not name it', () => {
  assert.equal(companyWord('Toyota Motor Corporation'), 'Toyota')
  assert.equal(companyWord('The Walt Disney Company'), 'Disney')
  assert.equal(companyWord('Amazon.com, Inc.'), 'Amazon')
  assert.equal(companyWord('Alphabet Inc.'), 'Alphabet')
})

test('one release on several wires is kept once; law firms and other firms\' releases go', () => {
  const news = [
    item('Bell Canada announces sale of minority ownership stake in Northwestel', '2026-12-10T08:00:00-05:00', 'Canada Newswire via QuoteMedia', 1),
    item('Bell Canada announces sale of minority ownership stake in Northwestel', '2026-12-10T08:01:00-05:00', 'PR Newswire via QuoteMedia', 2),
    item('ROSEN, A LEADING LAW FIRM, Encourages BCE Inc. Investors to Secure Counsel', '2026-12-09T09:00:00-05:00')
  ]
  const toronto = cleanAnnouncements(news, { symbol: 'BCE', us: false, name: 'BCE Inc.' })
  assert.deepEqual(toronto, [{ headline: 'Bell Canada announces sale of minority ownership stake in Northwestel', time: '2026-12-10T13:00:00.000Z', wire: 'Canada Newswire', url: 'https://money.tmx.com/en/quote/BCE/news/1' }])
  const us = cleanAnnouncements([
    item('The Walt Disney Company Names Jennifer Prince Its First Head of Commercial', '2026-12-10T09:00:00-05:00'),
    item('Pomerantz LLP Updates Shareholders on Legal Action Brought Against The Walt Disney Company', '2026-12-09T09:00:00-05:00'),
    item('DIS INVESTOR ALERT: Bronstein, Gewirtz and Grossman, LLC Reminds Stockholders', '2026-12-08T09:00:00-05:00'),
    item('NdotLight Officially Lists 3D Assets on Disney Partner Central', '2026-12-07T09:00:00-05:00')
  ], { symbol: 'DIS:US', us: true, name: 'The Walt Disney Company' })
  assert.deepEqual(us.map((entry) => entry.headline), ['The Walt Disney Company Names Jennifer Prince Its First Head of Commercial'])
})

test('an asset page asks once in six hours, and says when market data is off or there is nothing', () => {
  const calls = []
  const providers = fakeProviders({ calls, closes: { 'MFC.TO': [{ date: '2026-12-07', close: 56 }] }, news: { MFC: [item('Manulife Reports Third Quarter 2026 Results', '2026-12-10T07:00:00-05:00', 'Canada Newswire via QuoteMedia', 7)] } })
  return withApp({ providers }, async ({ ok }) => {
    const mfc = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'MFC.TO' })).asset
    const first = await ok('GET', `/api/assets/${mfc.id}/announcements`)
    assert.deepEqual(first, { enabled: true, items: [{ headline: 'Manulife Reports Third Quarter 2026 Results', time: '2026-12-10T12:00:00.000Z', wire: 'Canada Newswire', url: 'https://money.tmx.com/en/quote/MFC/news/7' }] })
    await ok('GET', `/api/assets/${mfc.id}/announcements`)
    assert.equal(calls.filter((entry) => entry.source === 'announcements').length, 1)
    const gold = (await ok('POST', '/api/assets', { provider: 'manual', symbol: 'gold', name: 'Gold bar', kind: 'commodity', currency: 'USD' })).asset
    assert.deepEqual(await ok('GET', `/api/assets/${gold.id}/announcements`), { enabled: true, items: null })
  })
})

test('with market data off nothing is asked', () => {
  const calls = []
  return withApp({ providers: fakeProviders({ calls }), env: { MARKET_DATA_ENABLED: 'false' } }, async ({ ok }) => {
    const gold = (await ok('POST', '/api/assets', { provider: 'manual', symbol: 'gold', name: 'Gold bar', kind: 'commodity', currency: 'USD' })).asset
    assert.deepEqual(await ok('GET', `/api/assets/${gold.id}/announcements`), { enabled: false, items: [] })
    assert.equal(calls.filter((entry) => entry.source === 'announcements').length, 0)
  })
})

test('an item without a numeric id or a date is left out', () => {
  const kept = cleanAnnouncements([
    { headline: 'Manulife News', datetime: '2026-12-10T07:00:00-05:00', source: 'X', newsid: 'javascript:alert(1)' },
    { headline: 'Manulife News', datetime: 'soon', source: 'X', newsid: 5 },
    { headline: 'Manulife News', datetime: '2026-12-10T07:00:00-05:00', source: 'X', newsid: 5 }
  ], { symbol: 'MFC', us: false, name: 'Manulife' })
  assert.deepEqual(kept.map((entry) => entry.url), ['https://money.tmx.com/en/quote/MFC/news/5'])
})

test('a headline shows characters, not HTML codes', () => {
  assert.equal(plainHeadline('Proposed Offering of $13&#xA0;Billion Notes'), 'Proposed Offering of $13 Billion Notes')
  assert.equal(plainHeadline(' Procter &amp; Gamble&#8217;s  results '), 'Procter & Gamble\u2019s results')
  assert.equal(plainHeadline('AT&T; R&D &bogus; &#0; &#x110000;'), 'AT&T; R&D &bogus;')
  assert.equal(plainHeadline(null), '')
})
