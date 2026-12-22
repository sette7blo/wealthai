// Omaha's yearly letters (instruction.md 9.19): written once a year from what
// Wealthai recorded, in one request without tools, and kept. The server
// writes it whether or not a page is watching; a letter that fails, is
// stopped or is cut off leaves the one before in place.
import { createLetterRepository } from '../db/repositories/letters.js'
import { httpError } from '../shared/http.js'
import { letterBasis, letterFacts, letterRecord, letterSpan, letterYear } from './letter-facts.js'
import { letterMessages, readLetter } from './letter-prompt.js'
import { profileBlock } from './prompts.js'

const MAX_NOTE = 2000
// A letter is thought over longer than an answer may take.
const PATIENCE_MS = 15 * 60 * 1000
// The letter is asked for on the Overview from December to March.
const DUE_MONTHS = new Set(['12', '01', '02', '03'])

function letterOut(row) {
  return {
    year: Number(row.year), writtenOn: row.written_on, through: row.through,
    complete: row.through === `${row.year}-12-31`,
    record: JSON.parse(row.record)
  }
}

// ai, model, reasoningEffort, profile: as the adviser service; readers: see
// letter-facts.js, plus firstTrade and today.
export function createLetterService(db, { ai, model, reasoningEffort = null, profile, readers }) {
  const repository = createLetterRepository(db)
  // The one letter being written, and why the last one failed.
  let writing = null
  let failed = null

  const ready = () => Boolean(ai) && profile().adviser
  const writable = () => letterYear(readers.today(), readers.firstTrade())
  const progress = () => writing && { year: writing.year, text: writing.text, elapsedMs: Date.now() - writing.startedAt }

  function overview() {
    const letters = repository.list().map(letterOut)
    const year = writable()
    return {
      letters,
      writable: year,
      // The year whose letter is waiting to be asked for, if any.
      due: ready() && year !== null && DUE_MONTHS.has(readers.today().slice(5, 7)) && !letters.some((letter) => letter.year === year) ? year : null,
      ready: ready(),
      writing: progress(),
      failed
    }
  }

  function get(year) {
    const row = repository.get(year)
    const open = writable() === year
    if (!row && !open) throw httpError('There is no letter for that year', 404)
    const span = letterSpan(year, readers.today())
    return {
      year,
      letter: row ? { ...letterOut(row), content: row.content, note: row.note } : null,
      writable: open,
      ready: ready(),
      span: open ? span : null,
      basis: open ? letterBasis(readers, span) : null,
      writing: writing?.year === year ? progress() : null,
      failed: failed?.year === year ? failed.error : null
    }
  }

  // Checks everything, then writes on its own; the page looks in with get.
  function write(year, input = {}) {
    if (!ai) throw httpError('Omaha is not set up: set AI_ENABLED, AI_API_KEY and AI_TEXT_MODEL', 503)
    const owner = profile()
    if (!owner.adviser) throw httpError('Omaha is off; turn it on in Settings', 409)
    if (writable() !== year) throw httpError('A letter is for the year that ended last, or for this one from December', 400)
    if (input.note !== undefined && input.note !== null && typeof input.note !== 'string') throw httpError('note must be text', 400)
    const note = input.note?.trim() ?? ''
    if (note.length > MAX_NOTE) throw httpError(`note is at most ${MAX_NOTE} characters`, 400)
    if (writing) throw httpError('Omaha is already writing a letter', 409)

    const today = readers.today()
    const span = letterSpan(year, today)
    const amounts = owner.adviserAmounts
    const before = repository.get(year - 1)
    // One written with amounts would give them away while they are off.
    const previous = before && (amounts || !before.amounts) ? { year: year - 1, content: before.content } : null
    const facts = letterFacts(readers, { year, span, amounts, note, previous })
    const record = letterRecord(readers.years({}), year)
    writing = { year, text: '', startedAt: Date.now(), stop: new AbortController() }
    failed = null
    const mine = writing
    const done = compose(mine, { owner, today, facts }).then((content) => {
      repository.save({ year, content, note: note || null, writtenOn: today, through: span.to, amounts, record: JSON.stringify(record) })
    }).catch((error) => {
      if (mine.stop.signal.aborted) return
      if (!error.statusCode) console.error(error)
      failed = { year, error: error.statusCode ? error.message : 'Omaha could not write the letter' }
    }).finally(() => { if (writing === mine) writing = null })
    return { writing: progress(), done }
  }

  async function compose(mine, { owner, today, facts }) {
    const { signal } = mine.stop
    const reply = await ai.streamChat({
      purpose: 'letter',
      model,
      reasoningEffort,
      messages: letterMessages({ profile: profileBlock(owner), today, facts }),
      signal,
      patience: PATIENCE_MS,
      onText: (piece) => { mine.text += piece }
    })
    if (signal.aborted) throw httpError('The letter was stopped', 499)
    const content = readLetter(reply.text)
    if (!content) throw httpError('The letter was cut off; ask for it again', 502)
    return content
  }

  function stop(year) {
    if (writing?.year !== year) throw httpError('No letter is being written for that year', 404)
    writing.stop.abort()
    writing = null
  }

  function remove(year) {
    if (writing?.year === year) throw httpError('Omaha is writing that letter; stop it first', 409)
    if (!repository.remove(year)) throw httpError('There is no letter for that year', 404)
  }

  return { overview, get, write, stop, remove }
}
