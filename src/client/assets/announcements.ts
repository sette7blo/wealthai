// What a company says about itself: its latest releases on the newswires,
// from TMX Money, headlines as written, each opening the release. Not market
// news or commentary. instruction.md 10.3.
import { el } from '../shared/dom.js'
import { request } from '../shared/http.js'
import { shortDate } from '../shared/money.js'
import type { Asset } from '../shared/wealth-api.js'

export interface Announcement { headline: string, time: string, wire: string | null, url: string }
// items: null where TMX covers no such listing (another exchange, a manual price).
interface Answer { enabled: boolean, items: Announcement[] | null }

const SHOWN = 5
const HINT = 'Releases the company sent to the newswires, as written, from TMX Money. Law firms\' notices and other companies\' releases that mention it are left out.'

function row(item: Announcement): HTMLElement {
  return el('li', {},
    el('a', { href: item.url, target: '_blank', rel: 'noopener noreferrer', text: item.headline }),
    el('small', { class: 'muted', text: [shortDate(item.time.slice(0, 10)), item.wire].filter(Boolean).join(', ') }))
}

export function announcementsSection(asset: Asset): HTMLElement | '' {
  if (asset.kind !== 'stock') return ''
  const section = el('section', { class: 'panel announcements', hidden: true })
  const head = (): HTMLElement => el('div', { class: 'panel-head' }, el('h2', { text: 'From the company' }))
  const show = (...children: Array<HTMLElement | string>): void => {
    section.replaceChildren(head(), ...children)
    section.hidden = false
  }
  request<Answer>(`/api/assets/${asset.id}/announcements`).then((answer) => {
    if (!answer.enabled) return show(el('p', { class: 'muted', text: 'Market data is off, so the company\'s announcements are not fetched.' }))
    if (answer.items === null) return
    if (!answer.items.length) return show(el('p', { class: 'muted', text: 'No releases from the company among its latest on the newswires.' }), el('p', { class: 'field-hint', text: HINT }))
    const items = answer.items
    const list = el('ul', { class: 'announcement-list' }, ...items.slice(0, SHOWN).map(row))
    const more = items.length > SHOWN ? el('button', { type: 'button', class: 'button button--small button--quiet', text: `Show all ${items.length}` }) : ''
    if (more) more.addEventListener('click', () => {
      list.replaceChildren(...items.map(row))
      more.remove()
    })
    show(list, more, el('p', { class: 'field-hint', text: HINT }))
  }, () => show(el('p', { class: 'muted', text: 'The company\'s announcements could not be fetched from TMX Money. Try again later.' })))
  return section
}
