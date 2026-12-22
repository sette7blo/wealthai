// Omaha's yearly letter on the Overview: when one is due or being written,
// and the way back to those kept. Nothing while there is neither.
import { el } from '../shared/dom.js'
import type { Letters } from '../shared/letters-api.js'

export function letterPanel(data: Letters | null): HTMLElement | '' {
  if (!data) return ''
  const { due, writing, letters } = data
  const year = writing?.year ?? due
  const older = letters.filter((letter) => letter.year !== year)
  if (year === null || year === undefined) {
    if (!older.length) return ''
    return el('p', { class: 'overview-letters' }, 'Omaha\'s letters: ', ...older.flatMap((letter, index) => [index ? ', ' : '', el('a', { href: `/letters/${letter.year}`, text: String(letter.year) })]))
  }
  return el('section', { class: 'panel overview-letter' },
    el('div', {}, el('h2', { text: `Your ${year} letter` }),
      el('p', { text: writing ? 'Omaha is writing it now.' : 'Omaha can look back on your year with you: your businesses, your decisions, and what to learn from them.' })),
    el('a', { class: 'button', href: `/letters/${year}`, text: writing ? 'See it' : 'Look back on it' }))
}
