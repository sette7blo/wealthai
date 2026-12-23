// Worth a look: a few cards on what happened to what you own or watch, and
// what is left to do. Each opens as a conversation with Omaha, or goes.
// Nothing while there is nothing. instruction.md 10.1.
import { openAdviser, REASON_EVENT } from '../shared/adviser-api.js'
import { wholePercent } from '../shared/check-box.js'
import { el, icon } from '../shared/dom.js'
import { ICONS } from '../shared/icons.js'
import { dismissMoment, listMoments, momentQuestion, momentText, type Moment } from '../shared/moments-api.js'

const SHOWN = 3

export function momentsPanel(options: { adviser: boolean }): HTMLElement {
  const holder = el('div', { class: 'moments-holder' })
  let every = false

  function card(moment: Moment): HTMLElement {
    const question = options.adviser ? momentQuestion(moment) : null
    const names = moment.assets.flatMap((asset, i) => [i ? (i === moment.assets.length - 1 ? ' and ' : ', ') : '', el('a', { href: `/assets/${asset.id}`, text: asset.symbol }), moment.assets.length > 1 && asset.below ? ` (${wholePercent(asset.below)})` : ''])
    const ask = el('button', { type: 'button', class: 'button button--small', text: moment.kind === 'reason' ? 'Let Omaha ask you' : 'Ask Omaha' })
    ask.addEventListener('click', () => openAdviser({ focus: { kind: 'asset', id: moment.assets[0].id }, question: question ?? undefined }))
    const dismiss = el('button', { type: 'button', class: 'icon-button moment__dismiss', 'aria-label': `Dismiss: ${moment.assets.map((asset) => asset.symbol).join(', ')} ${momentText(moment)}`, title: 'Dismiss' }, icon(ICONS.close, 16))
    const status = el('span', { class: 'field-error', role: 'status' })
    dismiss.addEventListener('click', () => {
      dismiss.disabled = true
      dismissMoment(moment.keys).then(draw, () => {
        dismiss.disabled = false
        status.textContent = 'That did not work; try again.'
      })
    })
    return el('li', { class: 'moment' },
      el('div', { class: 'moment__body' }, el('p', {}, ...names, ` ${momentText(moment)}`), question ? ask : '', status),
      dismiss)
  }

  function draw(moments: Moment[]): void {
    if (!moments.length) return holder.replaceChildren()
    const shown = every ? moments : moments.slice(0, SHOWN)
    const more = el('button', { type: 'button', class: 'link-button', text: `Show ${moments.length - shown.length} more` })
    more.addEventListener('click', () => {
      every = true
      draw(moments)
    })
    holder.replaceChildren(el('section', { class: 'panel moments' }, el('h2', { text: 'Worth a look' }), el('ul', {}, ...shown.map(card)), shown.length < moments.length ? more : ''))
  }

  // Extra: the page shows without it.
  const load = (): void => { listMoments().then(draw, () => holder.replaceChildren()) }
  // A reason saved in the chat over this page.
  const saved = (): void => {
    if (holder.isConnected) load()
    else window.removeEventListener(REASON_EVENT, saved)
  }
  window.addEventListener(REASON_EVENT, saved)
  load()
  return holder
}
