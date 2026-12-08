// Asset logos, fetched by the server once and kept, so the browser never asks
// a third party. A stock's square site icon comes from Google's favicon
// service for its website; a coin's image from CoinGecko. Only raster images
// are kept: an SVG can carry script.
import { sourceError } from './fetch-json.js'

const TIMEOUT_MS = 20_000
const MAX_BYTES = 256 * 1024
const AGENT = 'wealthai (self-hosted portfolio tracker)'
// Image hosts a logo may come from; a URL from a source answer goes nowhere else.
const HOSTS = /^(?:www\.google\.com|t\d\.gstatic\.com|coin-images\.coingecko\.com|assets\.coingecko\.com)$/

export function faviconUrl(host) {
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=128`
}

// The image type from its first bytes, or null.
export function sniffImage(bytes) {
  const b = bytes
  if (b.length < 12) return null
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png'
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg'
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return 'image/gif'
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp'
  if (b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0) return 'image/x-icon'
  return null
}

function allowed(url) {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' && HOSTS.test(parsed.hostname)
  } catch {
    return false
  }
}

// One image, or null when the source has none (404, or not an image).
export async function fetchImage(fetchImpl, source, url) {
  if (!allowed(url)) return null
  let response
  try {
    response = await fetchImpl(url, { headers: { 'User-Agent': AGENT, Accept: 'image/*' }, redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) })
    // Google answers with a redirect to gstatic; follow it only there.
    for (let hops = 0; hops < 3 && response.status >= 300 && response.status < 400; hops++) {
      const next = new URL(response.headers.get('location') ?? '', url).toString()
      if (!allowed(next)) return null
      response = await fetchImpl(next, { headers: { 'User-Agent': AGENT, Accept: 'image/*' }, redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) })
    }
  } catch (error) {
    throw sourceError(source, error?.name === 'TimeoutError' ? 'no answer in time' : 'could not be reached')
  }
  if (response.status === 404) return null
  if (response.status === 429) throw sourceError(source, 'too many requests, try again later')
  if (!response.ok) throw sourceError(source, `answered ${response.status}`)
  if (Number(response.headers.get('content-length')) > MAX_BYTES) return null
  const data = new Uint8Array(await response.arrayBuffer())
  if (data.length > MAX_BYTES) return null
  const mime = sniffImage(data)
  return mime ? { mime, data } : null
}

// coinImage(providerId) gives a coin's image URL from CoinGecko.
export function createLogoProvider(fetchImpl = fetch, { coinImage }) {
  async function logo(asset) {
    if (asset.website) return fetchImage(fetchImpl, 'Site icons', faviconUrl(asset.website))
    if (asset.provider === 'coingecko') {
      const url = await coinImage(asset.provider_id)
      return url ? fetchImage(fetchImpl, 'CoinGecko', url) : null
    }
    return null
  }
  return { logo }
}
