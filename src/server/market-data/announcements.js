// What a company says about itself: its releases on the newswires, from TMX
// Money (the API behind its website, free and keyless; only the ticker is
// sent). Not market commentary: no articles, no ratings, no summaries.
// instruction.md 6 and 10.3.
// - TSX and TSX Venture stocks (.TO, .V): the ticker as TMX writes it.
// - US listings (no suffix): the ticker with ":US". Their feeds carry law
//   firms' class-action solicitations and other companies' releases that
//   only mention the ticker, so only releases naming the company in their
//   first five words are kept.
// - Anything else (other exchanges, funds, coins): none.
import { fetchJson, sourceError } from './fetch-json.js'

const AGENT = { 'User-Agent': 'wealthai (self-hosted portfolio tracker)' }
const TMX = 'TMX Money'
const LIMIT = 60
export const SHOWN = 12
const QUERY = 'query news($symbol: String!, $page: Int!, $limit: Int!, $locale: String!) { news: getNewsForSymbol(symbol: $symbol, page: $page, limit: $limit, locale: $locale) { headline datetime source newsid } }'

// Law firms looking for plaintiffs, whatever their wording.
const SOLICITATION = /law firm|\bllp\b|investor alert|legal action|reminds? (investors|shareholders|stockholders)|investor counsel|class action|securities (fraud|litigation|claims?)|shareholder (alert|rights)|lawsuit|investors? (who|with) (lost|losses|purchased|bought)|deadline|investigat(ion|ing|es)|encourages .*(investors|shareholders)|\b(rosen|pomerantz|levi & korsinsky|bragar|faruqi|kaplan fox|glancy|bernstein liebhard|robbins geller|schall|gross law|portnoy|kessler topaz|bronstein)\b/i

// Words that do not name a company.
const GENERIC = new Set(['the', 'inc', 'corp', 'corporation', 'company', 'co', 'group', 'limited', 'ltd', 'plc', 'holdings', 'holding', 'sa', 'ag', 'nv', 'se', 'class', 'a', 'b'])

// Where an asset's announcements come from, and the symbol to ask with.
export function announcementSymbol(asset) {
  if (asset.provider !== 'yahoo' || asset.kind !== 'stock') return null
  const match = /^([A-Z0-9][A-Z0-9.\-]*?)(?:\.([A-Z]{1,2}))?$/.exec(String(asset.provider_id).toUpperCase())
  if (!match) return null
  // TMX writes class shares with a dot: "BBD-B.TO" is "BBD.B", "BRK-B" is "BRK.B:US".
  const ticker = match[1].replace(/-/g, '.')
  if (!match[2]) return { symbol: `${ticker}:US`, us: true }
  if (match[2] === 'TO' || match[2] === 'V') return { symbol: ticker, us: false }
  return null
}

// The word a company's own release would use: "Toyota" for "Toyota Motor
// Corporation", "Disney" for "The Walt Disney Company", "Amazon" for
// "Amazon.com, Inc.".
export function companyWord(name) {
  const words = String(name ?? '').replace(/\.com\b/gi, '').split(/[^A-Za-z0-9&']+/).filter(Boolean)
  const named = words.filter((word) => !GENERIC.has(word.toLowerCase()))
  // "The Walt Disney Company": the word before "Company" names it best.
  if (/^the$/i.test(words[0] ?? '') && named.length > 1) return named.at(-1)
  return named[0] ?? null
}

// A release by the company names it early: "Amazon.com, Inc. Announces...",
// "The Walt Disney Company Names..."; another firm's release mentions it late.
function namesFirst(headline, word) {
  if (!word) return false
  const key = word.toLowerCase().replace(/[^a-z0-9]/g, '')
  return headline.split(/\s+/).slice(0, 5).some((part) => part.toLowerCase().replace(/[^a-z0-9]/g, '').startsWith(key))
}

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

// The wires leave HTML codes in some headlines ("$13&#xA0;Billion"). The
// result is shown as text, never as HTML.
export function plainHeadline(value) {
  return String(value ?? '')
    .replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|([a-z]+));/gi, (code, hex, decimal, name) => {
      if (name) return NAMED[name.toLowerCase()] ?? code
      const point = hex ? parseInt(hex, 16) : Number(decimal)
      return point >= 32 && point <= 0x10ffff ? String.fromCodePoint(point) : ' '
    })
    .replace(/\s+/g, ' ').trim()
}

// news: TMX's items, newest first. One release sent on several wires is kept
// once, from the first wire listed.
export function cleanAnnouncements(news, { symbol, us, name }) {
  const word = us ? companyWord(name) : null
  const seen = new Set()
  const kept = []
  for (const item of news ?? []) {
    const headline = plainHeadline(item?.headline)
    const time = Date.parse(item?.datetime)
    // The link is built here, from digits only.
    if (!headline || !Number.isFinite(time) || !/^\d{1,20}$/.test(String(item?.newsid ?? ''))) continue
    if (SOLICITATION.test(headline)) continue
    if (us && !namesFirst(headline, word)) continue
    const key = `${headline.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()}|${new Date(time).toISOString().slice(0, 10)}`
    if (seen.has(key)) continue
    seen.add(key)
    kept.push({
      headline,
      time: new Date(time).toISOString(),
      wire: String(item.source ?? '').replace(/\s+via QuoteMedia$/i, '').trim() || null,
      url: `https://money.tmx.com/en/quote/${symbol}/news/${item.newsid}`
    })
  }
  return kept.slice(0, SHOWN)
}

export function createAnnouncementProvider(fetchImpl = fetch) {
  async function latest(asset) {
    const where = announcementSymbol(asset)
    if (!where) return null
    const answer = await fetchJson(fetchImpl, TMX, 'https://app-money.tmx.com/graphql', { ...AGENT, 'Content-Type': 'application/json' },
      { method: 'POST', body: JSON.stringify({ query: QUERY, variables: { symbol: where.symbol, page: 1, limit: LIMIT, locale: 'en' } }) })
    if (!Array.isArray(answer?.data?.news)) throw sourceError(TMX, 'answered without news')
    return cleanAnnouncements(answer.data.news, { ...where, name: asset.name })
  }
  return { latest }
}
