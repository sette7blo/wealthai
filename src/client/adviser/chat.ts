// One conversation: the turns so far, the answer streaming in, and the box
// for the next question. The answer is text, drawn with textContent only.
import { el } from '../shared/dom.js'
import { privacyOn } from '../shared/money.js'
import { askAdviser, createConversation, getConversation, type AdviserMessage, type NoteProposal } from '../shared/adviser-api.js'
import { acceptProposal, dismissProposal } from '../shared/wealth-api.js'
import { blocks, maskAmounts, readingLabel, sees, THINKING } from './persona.js'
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

// Dots, what Omaha is reading, and the time so far.
function waiting(): { element: HTMLElement, label: (text: string) => void, stop: () => void } {
  const text = el('span', { text: THINKING })
  const time = el('span', { class: 'adviser-waiting__time', 'aria-hidden': 'true', text: '0:00' })
  const element = el('div', { class: 'adviser-waiting', role: 'status' },
    el('span', { class: 'adviser-dots', 'aria-hidden': 'true' }, el('span'), el('span'), el('span')), text, time)
  const started = Date.now()
  const timer = window.setInterval(() => { time.textContent = elapsed(Date.now() - started) }, 1000)
  return { element, label: (value) => { text.textContent = value }, stop: () => window.clearInterval(timer) }
}

export function showChat(sheet: AdviserSheet, options: { question?: string, conversationId?: number, mode?: 'thesis' }): void {
  let conversationId = options.conversationId ?? null
  const turns: Turn[] = []
  // Proposals waiting for the owner, shown after the last answer.
  let proposals: NoteProposal[] = []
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
    log.replaceChildren(...turns.map(turnElement), ...proposals.map((proposal) => proposalCard(proposal, settled(proposal.id))))
  }

  async function ask(question: string): Promise<void> {
    send.disabled = true
    status.textContent = ''
    turns.push({ role: 'user', content: question })
    redraw()
    const wait = waiting()
    const bubble = el('div', { class: 'adviser-turn adviser-turn--assistant' }, wait.element)
    log.append(el('div', { class: 'adviser-row' }, adviserAvatar(), bubble))
    toBottom()
    let text = ''
    const first = turns.length === 1
    // The thesis mode goes with the question that opened the chat only.
    const mode = first && question === options.question ? options.mode : undefined
    try {
      if (conversationId === null) conversationId = (await createConversation(sheet.focus)).id
      const message: AdviserMessage = await askAdviser(conversationId, question, {
        signal: sheet.signal,
        mode,
        // The dots stay under the text until the answer is done: after its
        // first lines Omaha may still be searching for a minute or two.
        onTool: (name) => { wait.label(readingLabel(name)) },
        onProposal: (proposal) => { if (!proposals.some((entry) => entry.id === proposal.id)) proposals.push(proposal) },
        onText: (piece) => {
          const follow = nearBottom()
          text += piece
          drawText(bubble, text)
          bubble.append(wait.element)
          if (follow) toBottom()
        }
      })
      turns.push({ role: 'assistant', content: message.content })
    } catch (error) {
      if (sheet.signal.aborted) return
      turns.pop()
      // The server removed a conversation whose first question failed.
      if (first && !options.conversationId) conversationId = null
      input.value = question
      status.textContent = error instanceof Error ? error.message : 'Omaha could not answer.'
    } finally {
      wait.stop()
      send.disabled = false
    }
    redraw()
    if (!status.textContent) toBottom()
  }

  sheet.show({ title: 'Omaha', body, footer, redraw })
  if (conversationId !== null) {
    log.append(el('p', { class: 'adviser-muted', text: 'Loading the conversation...' }))
    getConversation(conversationId).then((conversation) => {
      turns.push(...conversation.messageList.map((m) => ({ role: m.role, content: m.content })))
      proposals = conversation.proposals ?? []
      redraw()
      toBottom()
    }, (error) => {
      log.replaceChildren()
      status.textContent = error instanceof Error ? error.message : 'The conversation could not be loaded.'
    })
  } else if (options.question) void ask(options.question)
  else input.focus()
}
