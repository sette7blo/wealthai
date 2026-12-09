// Fetches a fact sheet the owner linked to. The address is untrusted: only
// http(s) to a public address (checked when the connection is made, so a
// name cannot resolve elsewhere afterwards), at most a few redirects, a size
// cap and a time limit. Returns the bytes and their content type.
import dns from 'node:dns'
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'

import { httpError } from '../shared/http.js'

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024
const MAX_REDIRECTS = 3
const TIMEOUT_MS = 20000

const PRIVATE_V4 = [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]]
const toNumber = (address) => address.split('.').reduce((value, part) => value * 256 + Number(part), 0)

export function isPublicAddress(address) {
  if (net.isIPv4(address)) {
    const value = toNumber(address)
    return !PRIVATE_V4.some(([base, bits]) => Math.floor(value / 2 ** (32 - bits)) === Math.floor(toNumber(base) / 2 ** (32 - bits)))
  }
  if (net.isIPv6(address)) {
    const lower = address.toLowerCase()
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(lower)
    if (mapped) return isPublicAddress(mapped[1])
    return !(lower === '::' || lower === '::1' || /^f[cd]/.test(lower) || /^fe[89ab]/.test(lower) || /^ff/.test(lower))
  }
  return false
}

// Node asks for one address or, with all: true, for a list; every address
// given back must be public.
function safeLookup(hostname, options, callback) {
  dns.lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error)
    if (!addresses.length || addresses.some((entry) => !isPublicAddress(entry.address))) {
      return callback(httpError('That address is on a private network; give a public fact-sheet link', 400))
    }
    if (options.all) callback(null, addresses)
    else callback(null, addresses[0].address, addresses[0].family)
  })
}

export function checkUrl(value) {
  let url
  try {
    url = new URL(String(value ?? '').trim())
  } catch {
    throw httpError('Give the fact sheet\'s full address, starting with https://', 400)
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw httpError('Only http and https links can be read', 400)
  if (url.username || url.password) throw httpError('Links with a user name or password are not read', 400)
  if (net.isIP(url.hostname.replace(/^\[|\]$/g, '')) && !isPublicAddress(url.hostname.replace(/^\[|\]$/g, ''))) {
    throw httpError('That address is on a private network; give a public fact-sheet link', 400)
  }
  return url
}

function getOnce(url) {
  return new Promise((resolve, reject) => {
    const client = url.protocol === 'https:' ? https : http
    const req = client.get(url, {
      lookup: safeLookup,
      timeout: TIMEOUT_MS,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Wealthai)', Accept: 'application/pdf, text/html;q=0.9, text/plain;q=0.8' }
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume()
        resolve({ redirect: new URL(res.headers.location, url) })
        return
      }
      if (res.statusCode !== 200) {
        res.resume()
        reject(httpError(`The fact sheet could not be read: the site answered ${res.statusCode}. Download it and upload the PDF instead.`, 502))
        return
      }
      const declared = Number(res.headers['content-length'])
      if (declared > MAX_DOCUMENT_BYTES) {
        res.destroy()
        reject(httpError('The fact sheet is larger than 10 MB', 413))
        return
      }
      const chunks = []
      let size = 0
      res.on('data', (chunk) => {
        size += chunk.length
        if (size > MAX_DOCUMENT_BYTES) {
          res.destroy()
          reject(httpError('The fact sheet is larger than 10 MB', 413))
        } else chunks.push(chunk)
      })
      res.on('end', () => resolve({ bytes: Buffer.concat(chunks), type: String(res.headers['content-type'] ?? '') }))
      res.on('error', reject)
    })
    req.on('timeout', () => req.destroy(httpError('The fact sheet\'s site took too long to answer', 504)))
    req.on('error', (error) => reject(error.statusCode ? error : httpError('The fact sheet\'s site could not be reached', 502)))
  })
}

export async function fetchDocument(value) {
  let url = checkUrl(value)
  for (let hops = 0; hops <= MAX_REDIRECTS; hops += 1) {
    const result = await getOnce(url)
    if (!result.redirect) return result
    url = checkUrl(result.redirect.href)
  }
  throw httpError('The fact sheet\'s link redirects too many times', 502)
}
