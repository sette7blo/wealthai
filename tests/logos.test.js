import assert from 'node:assert/strict'
import test from 'node:test'

import { websiteHost } from '../src/server/assets/service.js'
import { faviconUrl, fetchImage, sniffImage } from '../src/server/market-data/logos.js'
import { mainHost, parseNasdaq } from '../src/server/market-data/profiles.js'
import { PNG, fakeProviders, withApp } from './helpers/app.js'

const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')

function answer(status, body = new Uint8Array(), headers = {}) {
  return { status, ok: status >= 200 && status < 300, headers: new Headers(headers), arrayBuffer: async () => body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) }
}

test('only raster images are recognised', () => {
  assert.equal(sniffImage(PNG), 'image/png')
  assert.equal(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])), 'image/jpeg')
  assert.equal(sniffImage(new Uint8Array([0, 0, 1, 0, 1, 0, 32, 32, 0, 0, 0, 0])), 'image/x-icon')
  assert.equal(sniffImage(SVG), null)
  assert.equal(sniffImage(new Uint8Array(3)), null)
})

test('an image follows redirects only to known image hosts', async () => {
  const seen = []
  const fetchImpl = async (url) => {
    seen.push(url)
    if (url.startsWith('https://www.google.com/')) return answer(301, undefined, { location: 'https://t1.gstatic.com/faviconV2?url=amazon.com' })
    return answer(200, PNG)
  }
  assert.deepEqual(await fetchImage(fetchImpl, 'Site icons', faviconUrl('amazon.com')), { mime: 'image/png', data: PNG })
  assert.equal(seen.length, 2)

  const elsewhere = async () => answer(302, undefined, { location: 'http://169.254.169.254/latest' })
  assert.equal(await fetchImage(elsewhere, 'Site icons', faviconUrl('amazon.com')), null)
  assert.equal(await fetchImage(async () => answer(200, PNG), 'X', 'https://evil.example/logo.png'), null)
})

test('a missing, oversized or non-image answer is no logo; a failure is an error', async () => {
  assert.equal(await fetchImage(async () => answer(404, PNG), 'Site icons', faviconUrl('a.com')), null)
  assert.equal(await fetchImage(async () => answer(200, SVG), 'Site icons', faviconUrl('a.com')), null)
  assert.equal(await fetchImage(async () => answer(200, new Uint8Array(300 * 1024)), 'Site icons', faviconUrl('a.com')), null)
  await assert.rejects(fetchImage(async () => answer(500), 'Site icons', faviconUrl('a.com')), /Site icons: answered 500/)
  await assert.rejects(fetchImage(async () => { throw new Error('down') }, 'Site icons', faviconUrl('a.com')), /could not be reached/)
})

test('a website is kept as its bare host', () => {
  assert.equal(websiteHost('https://www.Amazon.com/'), 'amazon.com')
  assert.equal(websiteHost('shopify.com'), 'shopify.com')
  assert.equal(websiteHost(''), null)
  assert.equal(websiteHost(null), null)
  assert.equal(websiteHost('localhost'), undefined)
  assert.equal(websiteHost('javascript:alert(1)'), undefined)
  assert.equal(websiteHost('10.0.0.1'), undefined)
})

test('the main site is the host most listings share', () => {
  assert.equal(mainHost(['https://apple.com/fr/', 'https://apple.com/de/', 'https://apple.com.cn/', 'https://www.apple.com/']), 'apple.com')
  assert.equal(mainHost([]), null)
  assert.deepEqual(parseNasdaq({ data: { Sector: { value: 'Technology' }, CompanyUrl: { value: 'https://www.asml.com' } } }), { sector: 'Technology', website: 'asml.com' })
})

const providers = (options = {}) => fakeProviders({ profiles: { AAPL: { country: 'United States', sector: 'Technology', website: 'apple.com' } }, ...options })

test('a stock gets its logo from its website and Wealthai serves it', () => withApp({ providers: providers() }, async ({ ok, api, server }) => {
  const created = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'AAPL' })).asset
  assert.equal(created.logo, null)
  await server.refreshMarketData()
  const asset = (await ok('GET', `/api/assets/${created.id}`)).asset
  assert.equal(asset.website, 'apple.com')
  assert.match(asset.logo, new RegExp(`^/api/assets/${created.id}/logo\\?v=`))
  const image = await api('GET', asset.logo)
  assert.equal(image.status, 200)
  assert.equal(image.headers.get('content-type'), 'image/png')
  assert.equal(image.headers.get('x-content-type-options'), 'nosniff')
  assert.equal(image.headers.get('content-security-policy'), "default-src 'none'")
  // Holdings carry it too.
  assert.ok((await ok('GET', '/api/assets')).assets[0].logo)
}))

test('an asset without a logo answers 404 and shows none', () => withApp({ providers: providers() }, async ({ ok, api, server }) => {
  const etf = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'VWCE.DE' })).asset
  await server.refreshMarketData()
  assert.equal((await ok('GET', `/api/assets/${etf.id}`)).asset.logo, null)
  assert.equal((await api('GET', `/api/assets/${etf.id}/logo`)).status, 404)
}))

test('a coin gets a logo; a website typed by hand fetches a new one', () => {
  const calls = []
  return withApp({ providers: providers({ calls }) }, async ({ ok, server }) => {
    const coin = (await ok('POST', '/api/assets', { provider: 'coingecko', providerId: 'bitcoin', currency: 'EUR' })).asset
    const etf = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'VWCE.DE' })).asset
    await server.refreshMarketData()
    assert.ok((await ok('GET', `/api/assets/${coin.id}`)).asset.logo)

    const saved = (await ok('PATCH', `/api/assets/${etf.id}`, { website: 'https://www.vanguard.com/' })).asset
    assert.equal(saved.website, 'vanguard.com')
    await server.refreshMarketData()
    assert.ok((await ok('GET', `/api/assets/${etf.id}`)).asset.logo)
    assert.ok(calls.some((call) => call.source === 'logo' && call.website === 'vanguard.com'))

    // Looked for once: more refreshes do not ask again.
    const before = calls.filter((call) => call.source === 'logo').length
    await server.refreshMarketData()
    assert.equal(calls.filter((call) => call.source === 'logo').length, before)
  })
})

test('a bad website is refused', () => withApp({ providers: providers() }, async ({ ok, api }) => {
  const etf = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'VWCE.DE' })).asset
  const result = await api('PATCH', `/api/assets/${etf.id}`, { website: 'javascript:alert(1)' })
  assert.equal(result.status, 400)
}))

test('a failing logo source is tried again next time', () => {
  const fail = new Set(['logo'])
  return withApp({ providers: providers({ fail }) }, async ({ ok, server }) => {
    const aapl = (await ok('POST', '/api/assets', { provider: 'yahoo', providerId: 'AAPL' })).asset
    const status = await server.refreshMarketData()
    assert.ok(status.errors.some((error) => /Site icons/.test(error.message)))
    fail.delete('logo')
    await server.refreshMarketData()
    assert.ok((await ok('GET', `/api/assets/${aapl.id}`)).asset.logo)
  })
})
