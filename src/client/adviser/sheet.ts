// Omaha's sheet: a start screen with starter questions, a chat, and the
// earlier conversations. Screens stack, so Back returns to the one before.
import { el, icon } from '../shared/dom.js'
import { ICONS } from '../shared/icons.js'
import { onPrivacyChange } from '../shared/money.js'
import { listConversations, type AdviserFocus } from '../shared/adviser-api.js'
import { showChat } from './chat.js'
import { showHistory } from './history.js'
import { GREETING, starterQuestions, subline, THESIS_QUESTION } from './persona.js'
import type { AdviserPage } from './place.js'

export interface Screen {
  title: string
  body: HTMLElement
  footer?: HTMLElement
  // Redraws the screen in place, after privacy mode changes.
  redraw?: () => void
}

export interface AdviserSheet {
  page: AdviserPage
  focus: AdviserFocus
  // "MFC.TO" or an account name; empty for the whole portfolio.
  label: string
  assetKind: string | null
  amounts: boolean
  show(screen: Screen, options?: { replace?: boolean }): void
  back(): void
  // Aborted when the sheet closes, so the page stops listening; the server
  // finishes the answer and keeps it.
  signal: AbortSignal
}

export function adviserAvatar(size: 'small' | 'large' = 'small'): HTMLElement {
  return el('span', { class: `adviser-avatar${size === 'large' ? ' adviser-avatar--large' : ''}`, 'aria-hidden': 'true' }, icon(ICONS.shield, size === 'large' ? 30 : 17))
}

export interface OpenOptions {
  page: AdviserPage
  focus: AdviserFocus
  label: string
  assetKind: string | null
  amounts: boolean
  conversationId?: number
  list?: boolean
  thesis?: boolean
  question?: string
}

export function openAdviserSheet(options: OpenOptions): void {
  const stop = new AbortController()
  const back = el('button', { type: 'button', class: 'icon-button adviser-sheet__back', 'aria-label': 'Back' }, icon(ICONS.back, 18))
  const title = el('h2')
  const close = el('button', { type: 'button', class: 'icon-button', 'aria-label': 'Close Omaha' }, icon(ICONS.close, 18))
  const content = el('div', { class: 'sheet-content adviser-sheet__content' })
  const footer = el('footer', { class: 'sheet-footer adviser-sheet__footer' })
  const dialog = el('dialog', { class: 'sheet adviser-sheet', 'aria-label': 'Omaha' },
    el('header', { class: 'sheet-heading' }, back, title, close), content, footer)

  const stack: Screen[] = []
  const paint = (): void => {
    const screen = stack.at(-1)
    if (!screen) return
    title.textContent = screen.title
    back.hidden = stack.length < 2
    content.replaceChildren(screen.body)
    footer.replaceChildren(...(screen.footer ? [screen.footer] : []))
    footer.hidden = !screen.footer
  }

  const sheet: AdviserSheet = {
    ...options,
    signal: stop.signal,
    show(screen, { replace = false } = {}) {
      if (replace) stack.pop()
      stack.push(screen)
      paint()
    },
    back() {
      if (stack.length > 1) stack.pop()
      paint()
    }
  }

  back.addEventListener('click', () => sheet.back())
  close.addEventListener('click', () => dialog.close())
  dialog.addEventListener('click', (event) => {
    if (event.target !== dialog) return
    const rect = dialog.getBoundingClientRect()
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close()
  })
  const stopPrivacy = onPrivacyChange(() => stack.at(-1)?.redraw?.())
  dialog.addEventListener('close', () => {
    stop.abort()
    stopPrivacy()
    const running = dialog.getAnimations?.() ?? []
    if (running.length) void Promise.allSettled(running.map((animation) => animation.finished)).then(() => dialog.remove())
    else dialog.remove()
  })
  document.body.append(dialog)
  dialog.showModal()

  showStart(sheet)
  if (options.conversationId) showChat(sheet, { conversationId: options.conversationId })
  else if (options.list) showHistory(sheet, { focus: options.focus })
  else if (options.thesis) showChat(sheet, { question: THESIS_QUESTION, mode: 'thesis' })
  else if (options.question) showChat(sheet, { question: options.question })
}

// The greeting, what Omaha is looking at, three questions that fit the
// page, and the way to earlier conversations.
function showStart(sheet: AdviserSheet): void {
  const earlier = el('button', { type: 'button', class: 'adviser-link', hidden: true })
  earlier.addEventListener('click', () => showHistory(sheet, { focus: sheet.label ? sheet.focus : null }))
  listConversations(sheet.label ? sheet.focus : undefined).then((list) => {
    if (!list.length) return
    earlier.textContent = sheet.label ? `Earlier conversations about ${sheet.label} (${list.length})` : `Earlier conversations (${list.length})`
    earlier.hidden = false
  }, () => {})

  const ask = (question: string): void => showChat(sheet, { question })
  const starters = starterQuestions(sheet.page, sheet.label, sheet.assetKind).map((question) => {
    const button = el('button', { type: 'button', class: 'adviser-starter', text: question })
    button.addEventListener('click', () => ask(question))
    return button
  })
  const body = el('div', { class: 'adviser-start' },
    el('div', { class: 'adviser-hero' }, adviserAvatar('large'),
      el('p', { class: 'adviser-hero__greeting', text: GREETING }),
      el('p', { class: 'adviser-muted', text: subline(sheet.label) })),
    el('div', { class: 'adviser-starters' }, ...starters),
    earlier)
  const { form } = questionForm(sheet, ask)
  sheet.show({ title: 'Omaha', body, footer: form })
}

// The question box, shared by the start screen and the chat.
export function questionForm(sheet: AdviserSheet, onAsk: (question: string) => void): { form: HTMLElement, input: HTMLTextAreaElement, send: HTMLButtonElement } {
  const input = el('textarea', { rows: 2, maxlength: 4000, 'aria-label': 'Your question', placeholder: sheet.label ? `Ask about ${sheet.label}...` : 'Ask Omaha...' })
  const send = el('button', { type: 'submit', class: 'button button--primary adviser-send', 'aria-label': 'Send' }, icon(ICONS.send, 18))
  const form = el('form', { class: 'adviser-form' }, input, send)
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    const question = input.value.trim()
    if (!question || send.disabled) return
    input.value = ''
    onAsk(question)
  })
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault()
      form.requestSubmit()
    }
  })
  return { form, input, send }
}
