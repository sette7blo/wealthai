// A fact sheet read for its split: the owner links to it or uploads it, the
// server keeps only its text, and Omaha proposes sector and country
// weights and the largest holdings. Only the text and the fund's name are sent; nothing is saved here.
// instruction.md 9.13.
import { documentText } from './document-text.js'
import { FACT_SHEET_PROMPT } from './prompt.js'
import { httpError } from '../shared/http.js'

const MAX_PROMPT_TEXT = 60000

function parseReply(text) {
  const body = String(text).replace(/^[\s\S]*?(\{)/, '$1').replace(/\}[^}]*$/, '}')
  try {
    const value = JSON.parse(body)
    if (value && typeof value === 'object') return value
  } catch {}
  throw httpError('Omaha did not return a split it could read; try again', 502)
}

const rows = (list) => (Array.isArray(list) ? list : [])
  .map((entry) => ({ name: String(entry?.name ?? '').trim().slice(0, 80), weight: Math.round(Number(entry?.weight) * 100) / 100 }))
  .filter((entry) => entry.name && Number.isFinite(entry.weight) && entry.weight > 0 && entry.weight <= 100)

const holdingRows = (list) => (Array.isArray(list) ? list : []).slice(0, 25)
  .map((entry) => ({ name: String(entry?.name ?? '').trim().slice(0, 80), symbol: typeof entry?.symbol === 'string' && entry.symbol.trim() ? entry.symbol.trim().slice(0, 20).toUpperCase() : null, weight: Math.round(Number(entry?.weight) * 100) / 100 }))
  .filter((entry) => entry.name && Number.isFinite(entry.weight) && entry.weight > 0 && entry.weight <= 100)

// ai: { streamChat } or null; profile(): { adviser }; getAsset(id);
// cleanWeights(list, dimension): the names the breakdown will store.
export function createFactSheetService({ ai, model, reasoningEffort, profile, getAsset, isFund, cleanWeights, fetchDocument }) {
  async function propose(assetId, { url = null, file = null, type = '' } = {}) {
    if (!ai) throw httpError('Omaha is not set up on this server', 503)
    if (!profile().adviser) throw httpError('Omaha is off; turn it on in Settings', 409)
    const asset = getAsset(assetId)
    if (!isFund(asset)) throw httpError('Only an ETF or a fund has a fact sheet to read', 400)
    let text
    if (file) text = documentText(file, type)
    else {
      const fetched = await fetchDocument(url)
      text = documentText(fetched.bytes, fetched.type)
    }
    const reply = await ai.streamChat({
      purpose: 'fact-sheet',
      model,
      reasoningEffort,
      messages: [
        { role: 'system', content: FACT_SHEET_PROMPT },
        { role: 'user', content: `The fund: ${asset.name} (${asset.symbol}).\n\nFact sheet text:\n${text.slice(0, MAX_PROMPT_TEXT)}` }
      ]
    })
    const value = parseReply(reply.text)
    if (value.matches === false) throw httpError(`This fact sheet is not about ${asset.symbol}. ${String(value.note ?? '').slice(0, 300)}`.trim(), 422)
    const asOf = /^\d{4}-\d{2}-\d{2}$/.test(String(value.asOf ?? '')) ? value.asOf : null
    // Names made the ones a save would store, so the owner sees them as saved.
    const clean = (list, dimension) => {
      try {
        return cleanWeights(rows(list), dimension)
      } catch {
        return rows(list)
      }
    }
    const mer = Number(value.mer)
    return {
      asOf,
      mer: value.mer !== null && value.mer !== undefined && Number.isFinite(mer) && mer >= 0 && mer <= 10 ? mer : null,
      source: url ? String(url).slice(0, 500) : 'Uploaded file',
      sectors: clean(value.sectors, 'sectors'),
      countries: clean(value.countries, 'countries'),
      holdings: holdingRows(value.holdings),
      note: String(value.note ?? '').slice(0, 400),
      characters: text.length
    }
  }
  return { propose }
}
