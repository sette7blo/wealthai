// One conversation: the turns so far, the answer streaming in, and the box
// for the next question. The answer is text, drawn with textContent only.
import { el } from '../shared/dom.js'
import { privacyOn } from '../shared/money.js'
import { askAdviser, createConversation, getConversation, stopAnswer, type FullConversation, type NoteProposal, type Progress, type ReasonDraft } from '../shared/adviser-api.js'
import { ApiError } from '../shared/http.js'
import { acceptProposal, dismissProposal } from '../shared/wealth-api.js'
import { blocks, maskAmounts, readingLabel, sees, THINKING } from './persona.js'
import { reasonCard } from './reason-card.js'
import { adviserAvatar, questionForm, type AdviserSheet } from './sheet.js'

interface Turn {
  role: 'user' | 'assistant'
  content: string
}

const shown = (text: string): string => (privacyOn() ? maskAmounts(text) : text)

function drawText(target: HTMLElement, text: string): void {
  target.replaceChildren(...blocks(shown(text)).map((block) => block.kind === 'p'
    ? el('p', { text: block.text })
    : el('ul', {}, ...block.items.map((item) => el('li', { text: item })))))
}

function turnElement(turn: Turn): HTMLElement {
  const bubble = el('div', { class: `adviser-turn adviser-turn--${turn.role}` })
  drawText(bubble, turn.content)
  return turn.role === 'assistant' ? el('div', { class: 'adviser-row' }, adviserAvatar(), bubble) : bubble
}

// A note Omaha proposes: kept in the owner's profile only when they press
// Remember (docs/omaha.md, What Omaha knows).
function proposalCard(proposal: NoteProposal, onDone: () => void): HTMLElement {
  const result = el('p', { class: 'adviser-proposal__result', role: 'status' })
  const act = (action: () => Promise<unknown>, done: string) => async (): Promise<void> => {
    remember.disabled = true
    dismiss.disabled = true
    try {
      await action()
      card.replaceChildren(el('p', { class: 'adviser-muted', text: done }))
      onDone()
    } catch (error) {
      result.textContent = error instanceof Error ? error.message : 'That did not work; try again.'
      remember.disabled = false
      dismiss.disabled = false
    }
  }
  const remember = el('button', { class: 'button button--small button--primary', type: 'button', text: 'Remember' })
  const dismiss = el('button', { class: 'button button--small button--quiet', type: 'button', text: 'Dismiss' })
  remember.addEventListener('click', act(() => acceptProposal(proposal.id), `Remembered in your profile: "${proposal.text}"`))
  dismiss.addEventListener('click', act(() => dismissProposal(proposal.id), 'Dismissed.'))
  const card = el('div', { class: 'adviser-proposal' },
    el('p', { class: 'adviser-proposal__label', text: 'Omaha suggests remembering' }),
    el('p', { class: 'adviser-proposal__text', text: proposal.text }),
    el('div', { class: 'adviser-proposal__actions' }, remember, dismiss),
    result)
  return card
}

const elapsed = (ms: number): string => {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

const pause = (ms: number): Promise<void> => new Promise((resolve) => { window.setTimeout(resolve, ms) })
// How often an answer the page no longer streams is looked at.
const LOOK_EVERY_MS = 2000

// Dots, what Omaha is reading, the time so far, and Stop.
function waiting(onStop: () => void, since = 0): { element: HTMLElement, label: (text: string) => void, stop: () => void } {
  const text = el('span', { text: THINKING })
  const time = el('span', { class: 'adviser-waiting__time', 'aria-hidden': 'true', text: elapsed(since) })
  const stop = el('button', { class: 'button button--small button--quiet', type: 'button', text: 'Stop', 'aria-label': 'Stop answering' })
  stop.addEventListener('click', onStop)
  const element = el('div', { class: 'adviser-waiting', role: 'status' },
    el('span', { class: 'adviser-dots', 'aria-hidden': 'true' }, el('span'), el('span'), el('span')), text, time, stop)
  const started = Date.now() - since
  const timer = window.setInterval(() => { time.textContent = elapsed(Date.now() - started) }, 1000)
  return { element, label: (value) => { text.textContent = value }, stop: () => window.clearInterval(timer) }
}

export function showChat(sheet: AdviserSheet, options: { question?: string, conversationId?: number, mode?: 'thesis' }): void {
  let conversationId = options.conversationId ?? null
  let focus = sheet.focus
  const turns: Turn[] = []
  // The answer being written, under the turns.
  let live: HTMLElement | null = null
  // Proposals waiting for the owner, shown after the last answer.
  let proposals: NoteProposal[] = []
  let reasons: ReasonDraft[] = []
  const log = el('div', { class: 'adviser-log', 'aria-live': 'polite' })
  const status = el('p', { class: 'adviser-error', role: 'alert' })
  const body = el('div', { class: 'adviser-chat' }, log, status)
  const { form, input, send } = questionForm(sheet, (question) => { void ask(question) })
  const footer = el('div', { class: 'adviser-footer' }, form, el('p', { class: 'adviser-caption', text: sees(sheet.amounts) }))

  const scroller = (): HTMLElement | null => body.closest('.sheet-content')
  const nearBottom = (): boolean => {
    const box = scroller()
    return !box || box.scrollHeight - box.scrollTop - box.clientHeight < 80
  }
  const toBottom = (): void => {
    const box = scroller()
    if (box) box.scrollTop = box.scrollHeight
  }
  const settled = (id: string) => (): void => { proposals = proposals.filter((entry) => entry.id !== id) }
  const redraw = (): void => {
    log.replaceChildren(...turns.map(turnElement), ...(live ? [live] : []), ...proposals.map((proposal) => proposalCard(proposal, settled(proposal.id))),
      ...reasons.map((reason) => reasonCard(reason, () => { reasons = reasons.filter((entry) => entry.assetId !== reason.assetId) })))
  }

  // Shows the answer being written until `get` has it. One that fails puts
  // the question back in the box: the server did not keep it either.
  async function answering(question: string, get: (view: { progress: (progress: Progress) => void, text: (piece: string) => void, label: (label: string) => void }) => Promise<string>, since = 0): Promise<void> {
    send.disabled = true
    status.textContent = ''
    const wait = waiting(() => {
      if (conversationId === null) return
      wait.label('Stopping')
      stopAnswer(conversationId).catch(() => {})
    }, since)
    const bubble = el('div', { class: 'adviser-turn adviser-turn--assistant' }, wait.element)
    live = el('div', { class: 'adviser-row' }, adviserAvatar(), bubble)
    redraw()
    toBottom()
    let text = ''
    // The dots stay under the text until the answer is done: after its
    // first lines Omaha may still be searching for a minute or two.
    const draw = (next: string): void => {
      if (next === text) return
      const follow = nearBottom()
      text = next
      drawText(bubble, text)
      bubble.append(wait.element)
      if (follow) toBottom()
    }
    try {
      const content = await get({
        progress: (progress) => {
          draw(progress.text)
          wait.label(progress.tool ? readingLabel(progress.tool) : THINKING)
        },
        text: (piece) => draw(text + piece),
        label: wait.label
      })
      turns.push({ role: 'assistant', content })
    } catch (error) {
      if (sheet.signal.aborted) return
      turns.pop()
      // The server removed a conversation whose first question failed.
      if (!turns.length) conversationId = null
      input.value = question
      status.textContent = error instanceof Error ? error.message : 'Omaha could not answer.'
    } finally {
      wait.stop()
      live = null
      send.disabled = false
    }
    redraw()
    if (!status.textContent) toBottom()
  }

  // An answer the page does not stream (opened midway, or the connection was
  // lost): looked at until the server has stored it.
  async function follow(id: number, onProgress: (progress: Progress) => void, onLost: () => void): Promise<string> {
    for (;;) {
      if (sheet.signal.aborted) throw new ApiError('Closed', 499)
      let conversation: FullConversation | null = null
      try {
        conversation = await getConversation(id)
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) break
        onLost()
      }
      if (conversation?.progress) onProgress(conversation.progress)
      else if (conversation) {
        const last = conversation.messageList.at(-1)
        if (last?.role !== 'assistant' || conversation.messageList.length <= turns.length) break
        proposals = conversation.proposals
        reasons = conversation.reasons
        return last.content
      }
      await pause(LOOK_EVERY_MS)
    }
    throw new ApiError('Omaha did not finish this answer. Try asking again.', 502)
  }

  async function ask(question: string): Promise<void> {
    const first = turns.length === 0
    // The thesis mode goes with the question that opened the chat only.
    const mode = first && question === options.question ? options.mode : undefined
    turns.push({ role: 'user', content: question })
    await answering(question, async (view) => {
      const id = conversationId ?? (await createConversation(focus)).id
      conversationId = id
      try {
        const message = await askAdviser(id, question, {
          signal: sheet.signal,
          mode,
          onTool: (name) => view.label(readingLabel(name)),
          onProposal: (proposal) => { if (!proposals.some((entry) => entry.id === proposal.id)) proposals.push(proposal) },
          onReason: (reason) => { reasons = [...reasons.filter((entry) => entry.assetId !== reason.assetId), reason] },
          onText: view.text
        })
        return message.content
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 0) throw error
        return follow(id, view.progress, () => view.label('Reconnecting'))
      }
    })
  }

  sheet.show({ title: 'Omaha', body, footer, redraw })
  if (conversationId !== null) {
    log.append(el('p', { class: 'adviser-muted', text: 'Loading the conversation...' }))
    getConversation(conversationId).then((conversation) => {
      turns.push(...conversation.messageList.map((m) => ({ role: m.role, content: m.content })))
      proposals = conversation.proposals ?? []
      reasons = conversation.reasons ?? []
      focus = conversation.focus
      const { id, progress } = conversation
      const last = turns.at(-1)
      if (progress && last?.role === 'user') {
        void answering(last.content, (view) => {
          view.progress(progress)
          return follow(id, view.progress, () => view.label('Reconnecting'))
        }, progress.elapsedMs)
        return
      }
      redraw()
      toBottom()
    }, (error) => {
      log.replaceChildren()
      status.textContent = error instanceof Error ? error.message : 'The conversation could not be loaded.'
    })
  } else if (options.question) void ask(options.question)
  else input.focus()
}
