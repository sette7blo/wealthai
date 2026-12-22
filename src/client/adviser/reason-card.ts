// Why the owner owns something, drafted by Omaha from their own answers: an
// editable box with Save and Dismiss (instruction.md 9.12). Saving writes it
// on the asset.
import { dismissReason, REASON_EVENT, type ReasonDraft } from '../shared/adviser-api.js'
import { el } from '../shared/dom.js'
import { updateAsset } from '../shared/wealth-api.js'

export function reasonCard(draft: ReasonDraft, onDone: () => void): HTMLElement {
  const area = el('textarea', { class: 'textarea', rows: 7, maxlength: 2000, 'aria-label': `Your reason for ${draft.symbol}` })
  area.value = draft.text
  // Kept when the chat is drawn again.
  area.addEventListener('input', () => { draft.text = area.value })
  const result = el('p', { class: 'adviser-proposal__result', role: 'status' })
  const save = el('button', { class: 'button button--small button--primary', type: 'button', text: draft.replaces ? 'Replace my reason' : 'Save' })
  const dismiss = el('button', { class: 'button button--small button--quiet', type: 'button', text: 'Dismiss' })
  const act = (action: () => Promise<unknown>, done: string) => async (): Promise<void> => {
    result.textContent = ''
    save.disabled = true
    dismiss.disabled = true
    try {
      await action()
      card.replaceChildren(el('p', { class: 'adviser-muted', text: done }))
      onDone()
    } catch (error) {
      result.textContent = error instanceof Error ? error.message : 'That did not work; try again.'
      save.disabled = false
      dismiss.disabled = false
    }
  }
  save.addEventListener('click', () => {
    if (!area.value.trim()) {
      result.textContent = 'Write something first, or dismiss it.'
      return
    }
    void act(async () => {
      await updateAsset(draft.assetId, { thesis: area.value })
      // Saved is what counts; a draft left behind is only offered again.
      await dismissReason(draft.assetId).catch(() => {})
      window.dispatchEvent(new CustomEvent<number>(REASON_EVENT, { detail: draft.assetId }))
    }, `Saved on ${draft.symbol}'s page. It is shown again when you record a sale.`)()
  })
  dismiss.addEventListener('click', act(() => dismissReason(draft.assetId), 'Dismissed.'))
  const card = el('div', { class: 'adviser-proposal' },
    el('p', { class: 'adviser-proposal__label', text: `Your reason for ${draft.symbol}, from your answers. Change anything${draft.replaces ? '; saving replaces the one you have' : ''}.` }),
    area,
    el('div', { class: 'adviser-proposal__actions adviser-proposal__actions--after' }, save, dismiss),
    result)
  return card
}
