// Omaha (instruction.md, Omaha): conversations kept in the database,
// and questions answered by a model that reads the portfolio through tools.
// It writes nothing but its own conversations, and notes it proposes for
// the owner's profile, kept only when the owner accepts them.
import { createConversationRepository } from '../db/repositories/conversations.js'
import { createFindingsRepository } from '../db/repositories/findings.js'
import { httpError } from '../shared/http.js'
import { createAnswers } from './answers.js'
import { ADVISER_PROMPT, focusLine, profileBlock } from './prompts.js'
import { THESIS_PROMPT } from './thesis-prompt.js'
import { createTools, PROPOSE_NOTE, PROPOSE_REASON, SEARCH_WEB } from './tools.js'
import { parseFindings, SEARCH_INSTRUCTIONS } from './web-search.js'

const MAX_QUESTION = 4000
const MAX_TURNS = 20
// Tool rounds per question; the last round is asked to answer without tools.
const MAX_ROUNDS = 6
const TITLE = 80
// Web searches in one answer.
const MAX_SEARCHES = 3
// A decision, a review or a thesis test is thought through one step harder
// than a plain question (docs/omaha.md, How Omaha speaks).
const HARDER = { low: 'medium', medium: 'high', high: 'high' }
const WEIGHTY = /\b(buy|buying|sell|selling|add|adding|trim|trimming|exit|should i|worth (owning|buying)|case against|four steps|review|pre-?mortem|thesis|wrong about)\b/i

// The effort for a question: harder for a thesis test or a decision; none
// set stays none, for providers without the setting.
export function effortFor(base, question, mode = null) {
  if (!base) return base
  return mode === 'thesis' || WEIGHTY.test(question) ? HARDER[base] ?? base : base
}

// An answer that says a draft waits for the owner, to edit and save.
const SAYS_DRAFT = /\bbelow,? for you to edit\b|\bdraft\b[^.?!]{0,40}\b(?:below|waits|waiting|ready)\b|\benough to draft\b/i
export const saysDraft = (text) => SAYS_DRAFT.test(text)

function conversationOut(row, answering = false) {
  return {
    id: Number(row.id),
    title: row.title,
    focus: { kind: row.focus_kind, id: row.focus_id === null ? null : Number(row.focus_id) },
    messages: Number(row.messages),
    answering,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

const messageOut = (row) => ({ id: Number(row.id), role: row.role, content: row.content, createdAt: row.created_at, usage: row.usage ? JSON.parse(row.usage) : null })

// ai: { ready, streamChat } or null; profile(): { adviser, adviserAmounts,
// baseCurrency }; readers: see tools.js, plus accountRows and today.
export function createAdviserService(db, { ai, model, reasoningEffort = null, profile, proposeNote = null, reasons = null, webSearch = false, createTally = () => ({ add() {}, result: () => null }), readers }) {
  const repository = createConversationRepository(db)
  const findings = createFindingsRepository(db)
  const answers = createAnswers()
  // A question the last run was still answering is not kept, like one that
  // failed.
  repository.removeUnanswered()
  const tools = createTools({ ...readers, findings: (assetId) => findings.list(assetId) })
  // Web search only where the provider has it (xAI's Responses API).
  const searching = Boolean(webSearch && ai?.searchWeb)
  const definitions = [...tools.definitions, ...(proposeNote ? [PROPOSE_NOTE] : []), ...(reasons ? [PROPOSE_REASON] : []), ...(searching ? [SEARCH_WEB] : [])]

  function focusOf(kind = 'portfolio', id = null) {
    if (kind === 'portfolio') return { kind, id: null }
    if (kind === 'account') {
      const account = readers.accountRows().find((row) => row.id === id)
      if (!account) throw httpError('focus.id does not name an account', 400)
      return { kind, id, account }
    }
    if (kind === 'asset') {
      const asset = readers.assets().find((row) => row.id === id)
      if (!asset) throw httpError('focus.id does not name an asset', 400)
      return { kind, id, asset }
    }
    throw httpError('focus.kind must be portfolio, account or asset', 400)
  }

  function list({ focusKind = null, focusId = null } = {}) {
    if (focusKind && !['portfolio', 'account', 'asset'].includes(focusKind)) throw httpError('focus must be portfolio, account or asset', 400)
    // One started but never answered is not a conversation yet.
    return repository.list({ focusKind, focusId: focusKind === 'portfolio' ? null : focusId }).filter((row) => Number(row.messages) > 0).map((row) => conversationOut(row, answers.has(Number(row.id))))
  }

  function found(id) {
    const row = repository.get(id)
    if (!row) throw httpError('Conversation not found', 404)
    return row
  }

  // With the notes Omaha proposed here that wait for the owner, and the
  // answer being written now, if any.
  const get = (id) => ({
    ...conversationOut(found(id), answers.has(id)),
    progress: answers.progress(id),
    messageList: repository.messages(id).map(messageOut),
    proposals: profile().proposals.filter((entry) => entry.conversationId === id),
    reasons: (reasons?.list() ?? []).filter((entry) => entry.conversationId === id).map(reasonOut).filter((entry) => entry.symbol)
  })

  function create(input = {}) {
    const focus = input.focus ?? {}
    const resolved = focusOf(focus.kind ?? 'portfolio', focus.id === undefined || focus.id === null ? null : Number(focus.id))
    const title = resolved.asset?.symbol ?? resolved.account?.name ?? 'Portfolio'
    return conversationOut(repository.create({ title, focusKind: resolved.kind, focusId: resolved.id }))
  }

  // Deleting a conversation stops the answer being written in it.
  function remove(id) {
    answers.stop(id)
    if (!repository.remove(id)) throw httpError('Conversation not found', 404)
  }

  function removeAll() {
    answers.stopAll()
    return { deleted: repository.removeAll() }
  }

  function stopAnswer(id) {
    if (!answers.stop(id)) throw httpError('Nothing is being answered here', 404)
  }

  // Checked before anything is stored or sent.
  function assertReady() {
    if (!ai) throw httpError('Omaha is not set up: set AI_ENABLED, AI_API_KEY and AI_TEXT_MODEL', 503)
    if (!profile().adviser) throw httpError('Omaha is off; turn it on in Settings', 409)
  }

  // A proposed note goes to the owner as a 'proposal' event; the model hears
  // that it waits for them, or why it was refused.
  function propose(args, conversationId, emit) {
    if (!proposeNote) return JSON.stringify({ error: 'Notes cannot be proposed here' })
    try {
      const parsed = JSON.parse(args || '{}')
      const proposal = proposeNote(parsed.text, conversationId)
      emit('proposal', { proposal })
      return JSON.stringify({ proposed: proposal.text, saved: false, note: 'The owner sees it with Remember and Dismiss; it is saved only if they press Remember.' })
    } catch (error) {
      return JSON.stringify({ error: error.statusCode ? error.message : 'The note could not be proposed' })
    }
  }

  // A drafted reason goes to the owner as a 'reason' event, to edit and save.
  function draftReason(args, conversationId, emit) {
    if (!reasons) return JSON.stringify({ error: 'Reasons cannot be proposed here' })
    try {
      const parsed = JSON.parse(args || '{}')
      const asset = tools.findAsset(parsed.symbol)
      if (!asset) return JSON.stringify({ error: `${parsed.symbol} is not in Wealthai` })
      emit('reason', { reason: reasonOut(reasons.propose(asset.id, parsed.text, conversationId)) })
      return JSON.stringify({ proposed: true, saved: false, note: 'The owner sees the draft under your answer, to edit and save. Do not repeat it.' })
    } catch (error) {
      return JSON.stringify({ error: error.statusCode ? error.message : 'The reason could not be proposed' })
    }
  }

  // Asks once for the draft alone; anything it writes beside it is left out.
  async function makeDraft(messages, said, { conversationId, effort, signal, emit, onUsage }) {
    const reply = await ai.streamChat({
      model,
      reasoningEffort: effort,
      messages: [...messages, { role: 'assistant', content: said }, { role: 'user', content: 'You said a draft is waiting, but you did not call propose_reason, so there is none. Call it now with my answers from this conversation.' }],
      tools: [PROPOSE_REASON],
      toolChoice: PROPOSE_REASON.function.name,
      signal,
      onUsage
    })
    const call = reply.toolCalls.find((entry) => entry.name === PROPOSE_REASON.function.name)
    const result = call ? JSON.parse(draftReason(call.arguments, conversationId, emit)) : {}
    if (!result.proposed) throw httpError('Omaha could not make the draft; ask it again', 502)
  }

  // With the asset's symbol and whether it has a reason already.
  function reasonOut(draft) {
    const asset = readers.assets().find((row) => row.id === draft.assetId)
    return { assetId: draft.assetId, symbol: asset?.symbol ?? '', text: draft.text, replaces: Boolean(asset?.thesis?.trim()) }
  }

  // One web search for the model: the findings, with their sources checked
  // against what the search returned; those about a company are kept.
  async function search(args, conversationId, searches, signal, onUsage) {
    if (!searching) return JSON.stringify({ error: 'Web search is not available here' })
    if (searches.count >= MAX_SEARCHES) return JSON.stringify({ error: `At most ${MAX_SEARCHES} searches an answer: answer with what you have` })
    let parsed
    try {
      parsed = JSON.parse(args || '{}')
    } catch {
      return JSON.stringify({ error: 'The arguments were not JSON' })
    }
    const query = typeof parsed.query === 'string' ? parsed.query.replace(/\s+/g, ' ').trim().slice(0, 300) : ''
    if (!query) return JSON.stringify({ error: 'Say what to look up' })
    const asset = parsed.symbol ? tools.findAsset(parsed.symbol) : null
    if (parsed.symbol && !asset) return JSON.stringify({ error: `${parsed.symbol} is not in Wealthai` })
    searches.count += 1
    try {
      const day = readers.today()
      const answer = await ai.searchWeb({ model, instructions: SEARCH_INSTRUCTIONS, query, reasoningEffort: reasoningEffort ? 'low' : null, signal, onUsage })
      const found = parseFindings(answer.text, answer.sources, day)
      if (asset && found.length) findings.add(asset.id, found, { checked: day, query, conversationId })
      return JSON.stringify({ query, checked: day, kept: Boolean(asset && found.length), findings: found })
    } catch (error) {
      if (signal?.aborted) throw error
      return JSON.stringify({ error: error.statusCode ? error.message : 'The web search failed' })
    }
  }

  const listFindings = (assetId) => findings.list(Number(assetId)).map((row) => ({ id: Number(row.id), fact: row.fact, url: row.url, title: row.title, published: row.published, checked: row.checked }))
  function removeFinding(id) {
    if (!findings.remove(Number(id))) throw httpError('Finding not found', 404)
  }

  // emit(event, data) sends to the owner: 'text' pieces, 'tool' names while
  // the figures are read, then 'done' with the stored answer. A failure
  // removes the question again, so asking twice does not repeat it, and a
  // conversation whose first question fails is removed with it. It goes on
  // when nobody listens any more; stopAnswer ends it.
  async function ask(conversationId, input = {}, { emit = () => {} } = {}) {
    assertReady()
    const row = found(conversationId)
    const question = typeof input.content === 'string' ? input.content.trim() : ''
    if (!question) throw httpError('Ask a question first', 400)
    if (question.length > MAX_QUESTION) throw httpError(`A question is at most ${MAX_QUESTION} characters`, 400)
    const focus = focusOf(row.focus_kind, row.focus_id === null ? null : Number(row.focus_id))
    const owner = profile()
    const { adviserAmounts: amounts, baseCurrency } = owner
    // A thesis test is about one stock with a written reason; checked before
    // anything is stored or sent.
    let thesis = ''
    if (input.mode === 'thesis') {
      if (focus.kind !== 'asset' || focus.asset.kind !== 'stock') throw httpError('A thesis test is for a stock', 400)
      if (!focus.asset.thesis?.trim()) throw httpError('Write the reason first', 400)
      thesis = `\n\n${THESIS_PROMPT}\n\nBusiness data (JSON): ${tools.run('business', JSON.stringify({ symbol: focus.asset.symbol }), { amounts })}`
    } else if (input.mode !== undefined && input.mode !== null) throw httpError('mode must be thesis', 400)

    const earlier = repository.messages(conversationId).slice(-MAX_TURNS).map((m) => ({ role: m.role, content: m.content }))
    const running = answers.start(conversationId)
    const { signal } = running.stop
    const first = Number(row.messages) === 0
    const questionId = repository.addMessage(conversationId, 'user', question)
    if (first) repository.setTitle(conversationId, question.replace(/\s+/g, ' ').slice(0, TITLE))
    const system = `${ADVISER_PROMPT}\n\nToday is ${readers.today()}. Totals are in ${baseCurrency}. ${focusLine(focus)}\n\n${profileBlock(owner)}${thesis}`
    const messages = [{ role: 'system', content: system }, ...earlier, { role: 'user', content: question }]

    const effort = effortFor(reasoningEffort, question, input.mode)
    const searches = { count: 0 }
    // What the answer takes, all its requests together.
    const tally = createTally()
    let answer = ''
    let drafted = false
    try {
      for (let round = 0; round < MAX_ROUNDS; round += 1) {
        const last = round === MAX_ROUNDS - 1
        // Omaha turned off meanwhile: nothing more is sent.
        if (round && !profile().adviser) throw httpError('Omaha is off; turn it on in Settings', 409)
        // Text before a tool call ("I'll look at the figures") is its own
        // paragraph, apart from what follows.
        let opened = false
        const reply = await ai.streamChat({
          model,
          reasoningEffort: effort,
          messages,
          tools: last ? [] : definitions,
          signal,
          onUsage: tally.add,
          onText: (piece) => {
            const text = !opened && answer && !answer.endsWith('\n') ? `\n\n${piece}` : piece
            opened = true
            answer += text
            running.text = answer
            emit('text', { text })
          }
        })
        if (signal.aborted) throw httpError('The question was stopped', 499)
        if (!reply.toolCalls.length) {
          // It says a draft waits and never made one: it makes it now, so
          // what the owner reads is true.
          if (reasons && !drafted && saysDraft(reply.text)) await makeDraft(messages, reply.text, { conversationId, effort, signal, emit, onUsage: tally.add })
          break
        }
        drafted ||= reply.toolCalls.some((call) => call.name === PROPOSE_REASON.function.name)
        messages.push({
          role: 'assistant',
          content: reply.text || null,
          tool_calls: reply.toolCalls.map((call, index) => ({ id: call.id || `call_${round}_${index}`, type: 'function', function: { name: call.name, arguments: call.arguments || '{}' } }))
        })
        // The calls of one round run together: web searches take seconds
        // each, so asked at once they wait for each other only once.
        for (const call of reply.toolCalls) {
          running.tool = call.name
          emit('tool', { name: call.name })
        }
        const contents = await Promise.all(reply.toolCalls.map((call) => call.name === PROPOSE_NOTE.function.name ? propose(call.arguments, conversationId, emit)
          : call.name === PROPOSE_REASON.function.name ? draftReason(call.arguments, conversationId, emit)
          : call.name === SEARCH_WEB.function.name ? search(call.arguments, conversationId, searches, signal, tally.add)
            : tools.run(call.name, call.arguments, { amounts })))
        for (const [index, call] of reply.toolCalls.entries()) messages.push({ role: 'tool', tool_call_id: call.id || `call_${round}_${index}`, content: contents[index] })
      }
      answer = answer.trim()
      if (!answer) throw httpError('Omaha gave no answer; try asking again', 502)
      const id = repository.addMessage(conversationId, 'assistant', answer, tally.result())
      const message = messageOut(repository.messages(conversationId).find((m) => Number(m.id) === id))
      answers.finish(conversationId)
      emit('done', { message })
      return message
    } catch (error) {
      repository.removeMessage(questionId)
      // A first question that fails leaves nothing behind.
      if (first) repository.remove(conversationId)
      throw error
    } finally {
      answers.finish(conversationId)
    }
  }

  return { list, get, create, remove, removeAll, ask, stopAnswer, listFindings, removeFinding, webSearch: searching }
}
