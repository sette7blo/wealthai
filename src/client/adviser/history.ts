// Earlier conversations, newest first: open one to carry on, delete one, or
// delete them all. Filtered to one asset or account when opened from it.
import { el, icon } from '../shared/dom.js'
import { ICONS } from '../shared/icons.js'
import { shortDate } from '../shared/money.js'
import { deleteAllConversations, deleteConversation, listConversations, type AdviserFocus, type Conversation } from '../shared/adviser-api.js'
import { listAccounts, listAssets } from '../shared/wealth-api.js'
import { showChat } from './chat.js'
import type { AdviserSheet } from './sheet.js'

const message = (error: unknown): string => (error instanceof Error ? error.message : 'That did not work.')

// A second tap confirms; anything else puts the first button back.
function confirmButton(label: string, confirmLabel: string, onConfirm: () => Promise<void>): HTMLElement {
  const holder = el('span', { class: 'adviser-confirm' })
  const start = el('button', { type: 'button', class: 'icon-button', 'aria-label': label, title: label }, icon(ICONS.trash, 18))
  const reset = (): void => { holder.replaceChildren(start) }
  start.addEventListener('click', () => {
    const yes = el('button', { type: 'button', class: 'button button--small button--danger', text: confirmLabel })
    const no = el('button', { type: 'button', class: 'button button--small', text: 'Keep' })
    no.addEventListener('click', reset)
    yes.addEventListener('click', () => {
      yes.disabled = true
      no.disabled = true
      onConfirm().catch(reset)
    })
    holder.replaceChildren(yes, no)
  })
  reset()
  return holder
}

export function showHistory(sheet: AdviserSheet, options: { focus: AdviserFocus | null }): void {
  const list = el('div', { class: 'adviser-history' }, el('p', { class: 'adviser-muted', text: 'Loading...' }))
  const status = el('p', { class: 'adviser-error', role: 'alert' })
  const body = el('div', {}, list, status)
  const filtered = options.focus !== null && options.focus.kind !== 'portfolio'
  let names = new Map<string, string>()

  const focusName = (focus: AdviserFocus): string => (focus.kind === 'portfolio' ? 'Portfolio' : names.get(`${focus.kind}:${focus.id}`) ?? (focus.kind === 'asset' ? 'An asset' : 'An account'))

  const row = (conversation: Conversation): HTMLElement => {
    const open = el('button', { type: 'button', class: 'adviser-history__open' },
      el('strong', { text: conversation.title }),
      el('span', { text: `${focusName(conversation.focus)} · ${shortDate(conversation.updatedAt.slice(0, 10))} · ${conversation.answering ? 'Answering now' : `${conversation.messages} message${conversation.messages === 1 ? '' : 's'}`}` }))
    open.addEventListener('click', () => showChat(sheet, { conversationId: conversation.id }))
    const remove = confirmButton(`Delete "${conversation.title}"`, 'Delete', async () => {
      try {
        await deleteConversation(conversation.id)
        load()
      } catch (error) {
        status.textContent = message(error)
        throw error
      }
    })
    return el('div', { class: 'adviser-history__row' }, open, remove)
  }

  const load = (): void => {
    status.textContent = ''
    Promise.all([listConversations(filtered ? options.focus ?? undefined : undefined), listAssets(), listAccounts()]).then(([conversations, assets, accounts]) => {
      names = new Map([...assets.map((a): [string, string] => [`asset:${a.id}`, a.symbol]), ...accounts.map((a): [string, string] => [`account:${a.id}`, a.name])])
      if (!conversations.length) {
        list.replaceChildren(el('p', { class: 'adviser-muted', text: 'No conversations yet. Ask a question to start one; it is kept here until you delete it.' }))
        return
      }
      const all = filtered ? null : el('div', { class: 'adviser-history__all' },
        el('span', { class: 'adviser-muted', text: 'Delete every conversation' }),
        confirmButton('Delete all conversations', `Delete all ${conversations.length}`, async () => {
          try {
            await deleteAllConversations()
            load()
          } catch (error) {
            status.textContent = message(error)
            throw error
          }
        }))
      list.replaceChildren(...conversations.map(row), ...(all ? [all] : []))
    }, (error) => {
      list.replaceChildren()
      status.textContent = message(error)
    })
  }

  sheet.show({ title: filtered ? `Conversations about ${sheet.label || focusName(options.focus as AdviserFocus)}` : 'Conversations', body })
  load()
}
