// The owner's preferences: the base currency every total is shown in, the
// benchmark asset the portfolio is compared with, the long view, the margin
// of safety the checklist wants, and whether Omaha is on and may send
// amounts. And the owner's profile for Omaha (docs/omaha.md, What Omaha
// knows): goals, horizon, circle of competence, their own rules, the cash
// cushion they want, the notes they accepted, and Omaha's proposals waiting
// for them. Kept in settings, so in every backup. Privacy mode is per device
// and lives in the browser.
import { randomUUID } from 'node:crypto'
import { createSettingsRepository } from '../db/repositories/settings.js'
import { currencyCode, id } from '../shared/fields.js'
import { httpError } from '../shared/http.js'

const KEYS = { baseCurrency: 'profile.baseCurrency', benchmark: 'profile.benchmarkAssetId', longView: 'profile.longView', adviser: 'profile.adviser', adviserAmounts: 'profile.adviserAmounts', adviserNews: 'profile.adviserNews', newsLog: 'profile.newsLog', marginWanted: 'profile.marginWanted', goals: 'profile.goals', horizon: 'profile.horizon', circle: 'profile.circle', rules: 'profile.rules', cashCushion: 'profile.cashCushion', largestShare: 'profile.largestShare', notes: 'profile.notes', proposals: 'profile.proposals', reasons: 'profile.reasonDrafts' }
const DEFAULT_CURRENCY = 'EUR'
// The discount below the owner's value the price test wants: a quarter by
// default, up to nine tenths. instruction.md 9.11.
const MARGIN_WANTED = 0.25
const MARGIN_MAX = 0.9
const TEXTS = ['goals', 'horizon', 'circle', 'rules']
const SHARES = ['cashCushion', 'largestShare']
const TEXT_MAX = 2000
// The cash cushion wanted and the largest share for one holding.
const SHARE_MAX = 0.9
const NOTE_MAX = 300
const NOTES_MAX = 50
const PROPOSALS_MAX = 20
// As long as the reason on an asset may be.
const REASON_MAX = 2000

// assetExists(id): whether an asset can be the benchmark.
export function createProfileService(db, { assetExists = () => true, onBenchmarkChanged = () => {}, today = () => new Date().toISOString().slice(0, 10) } = {}) {
  const settings = createSettingsRepository(db)

  function getProfile() {
    const values = settings.getMany(Object.values(KEYS))
    const benchmark = values[KEYS.benchmark] ?? null
    return {
      baseCurrency: values[KEYS.baseCurrency] ?? DEFAULT_CURRENCY,
      benchmarkAssetId: benchmark !== null && assetExists(Number(benchmark)) ? Number(benchmark) : null,
      // The long view unless the owner chose the chart and today's change first.
      longView: values[KEYS.longView] !== false,
      adviser: values[KEYS.adviser] === true,
      adviserAmounts: values[KEYS.adviserAmounts] === true,
      // News looked up ahead of time: the provider charges, so off until asked.
      adviserNews: values[KEYS.adviserNews] === true,
      marginWanted: Number.isFinite(values[KEYS.marginWanted]) ? values[KEYS.marginWanted] : MARGIN_WANTED,
      ...Object.fromEntries(TEXTS.map((name) => [name, typeof values[KEYS[name]] === 'string' ? values[KEYS[name]] : ''])),
      ...Object.fromEntries(SHARES.map((name) => [name, Number.isFinite(values[KEYS[name]]) ? values[KEYS[name]] : null])),
      notes: Array.isArray(values[KEYS.notes]) ? values[KEYS.notes] : [],
      proposals: Array.isArray(values[KEYS.proposals]) ? values[KEYS.proposals] : []
    }
  }

  function updateProfile(input = {}) {
    const changes = []
    if (input.baseCurrency !== undefined) changes.push([KEYS.baseCurrency, currencyCode(input.baseCurrency, 'baseCurrency')])
    if (input.benchmarkAssetId !== undefined) {
      const assetId = input.benchmarkAssetId === null ? null : id(input.benchmarkAssetId, 'benchmarkAssetId')
      if (assetId !== null && !assetExists(assetId)) throw httpError('benchmarkAssetId does not name an asset', 400)
      changes.push([KEYS.benchmark, assetId])
    }
    for (const name of ['longView', 'adviser', 'adviserAmounts', 'adviserNews']) {
      if (input[name] === undefined) continue
      if (typeof input[name] !== 'boolean') throw httpError(`${name} must be true or false`, 400)
      changes.push([KEYS[name], input[name]])
    }
    if (input.marginWanted !== undefined) {
      const wanted = input.marginWanted
      if (typeof wanted !== 'number' || !Number.isFinite(wanted) || wanted < 0 || wanted > MARGIN_MAX) throw httpError(`marginWanted must be a number from 0 to ${MARGIN_MAX}`, 400)
      changes.push([KEYS.marginWanted, Math.round(wanted * 1000) / 1000])
    }
    for (const name of TEXTS) {
      if (input[name] === undefined) continue
      if (input[name] !== null && typeof input[name] !== 'string') throw httpError(`${name} must be text`, 400)
      const text = (input[name] ?? '').trim()
      if (text.length > TEXT_MAX) throw httpError(`${name} is at most ${TEXT_MAX} characters`, 400)
      changes.push([KEYS[name], text])
    }
    for (const name of SHARES) {
      const share = input[name]
      if (share === undefined) continue
      if (share !== null && (typeof share !== 'number' || !Number.isFinite(share) || share < 0 || share > SHARE_MAX)) throw httpError(`${name} must be a number from 0 to ${SHARE_MAX}, or null`, 400)
      changes.push([KEYS[name], share === null ? null : Math.round(share * 1000) / 1000])
    }
    // Notes are only removed here: the ids to keep.
    if (input.notes !== undefined) {
      if (!Array.isArray(input.notes) || !input.notes.every((entry) => typeof entry === 'string')) throw httpError('notes must be the ids of the notes to keep', 400)
      const keep = new Set(input.notes)
      changes.push([KEYS.notes, getProfile().notes.filter((note) => keep.has(note.id))])
    }
    if (changes.length) settings.setMany(changes)
    if (input.benchmarkAssetId) onBenchmarkChanged(Number(input.benchmarkAssetId))
    return getProfile()
  }

  // Omaha proposes a note; nothing is kept as known until the owner accepts.
  function propose(text, conversationId = null) {
    const clean = typeof text === 'string' ? text.replace(/\s+/g, ' ').trim() : ''
    if (!clean) throw httpError('A note needs text', 400)
    if (clean.length > NOTE_MAX) throw httpError(`A note is at most ${NOTE_MAX} characters`, 400)
    const { proposals, notes } = getProfile()
    const same = (entry) => entry.text.toLowerCase() === clean.toLowerCase()
    if (notes.some(same)) throw httpError('That is already noted', 409)
    const pending = proposals.find(same)
    if (pending) return pending
    if (proposals.length >= PROPOSALS_MAX) throw httpError(`At most ${PROPOSALS_MAX} proposals wait at once`, 409)
    const proposal = { id: randomUUID(), text: clean, conversationId, createdAt: today() }
    settings.setMany([[KEYS.proposals, [...proposals, proposal]]])
    return proposal
  }

  function pendingProposal(id) {
    const proposal = getProfile().proposals.find((entry) => entry.id === id)
    if (!proposal) throw httpError('Proposal not found', 404)
    return proposal
  }

  function acceptProposal(id) {
    const proposal = pendingProposal(id)
    const { notes, proposals } = getProfile()
    if (notes.length >= NOTES_MAX) throw httpError(`At most ${NOTES_MAX} notes; remove one first`, 409)
    settings.setMany([
      [KEYS.notes, [...notes, { id: proposal.id, text: proposal.text, addedAt: today() }]],
      [KEYS.proposals, proposals.filter((entry) => entry.id !== id)]
    ])
    return getProfile()
  }

  function dismissProposal(id) {
    pendingProposal(id)
    settings.setMany([[KEYS.proposals, getProfile().proposals.filter((entry) => entry.id !== id)]])
    return getProfile()
  }

  // Drafts of why the owner owns something, from their own answers to Omaha:
  // one per asset, the newest, until they save it on the asset or dismiss it.
  function reasonDrafts() {
    const drafts = settings.getMany([KEYS.reasons])[KEYS.reasons]
    return Array.isArray(drafts) ? drafts : []
  }

  function draftReason(assetId, text, conversationId = null) {
    const clean = typeof text === 'string' ? text.trim() : ''
    if (!clean) throw httpError('A reason needs text', 400)
    if (clean.length > REASON_MAX) throw httpError(`A reason is at most ${REASON_MAX} characters`, 400)
    const draft = { assetId, text: clean, conversationId, createdAt: today() }
    settings.setMany([[KEYS.reasons, [...reasonDrafts().filter((entry) => entry.assetId !== assetId), draft]]])
    return draft
  }

  function dismissReason(assetId) {
    const drafts = reasonDrafts()
    if (!drafts.some((entry) => entry.assetId === assetId)) throw httpError('No draft for that asset', 404)
    settings.setMany([[KEYS.reasons, drafts.filter((entry) => entry.assetId !== assetId)]])
  }

  // When each stock's news was last looked up ahead of time, by asset id.
  const newsLog = {
    read: () => settings.getMany([KEYS.newsLog])[KEYS.newsLog] ?? {},
    write: (entries) => settings.setMany([[KEYS.newsLog, entries]])
  }

  return { newsLog, reasonDrafts, draftReason, dismissReason, getProfile, updateProfile, propose, acceptProposal, dismissProposal }
}
