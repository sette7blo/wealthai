// Omaha's yearly letter on the Overview: a small cover, like the opening of the
// letter it leads to. Nothing while there is no letter to write or to read.
import { el, icon } from '../shared/dom.js'
import { ICONS } from '../shared/icons.js'
import type { Letters } from '../shared/letters-api.js'
import { shortDate } from '../shared/money.js'

export interface LetterCover {
  year: number
  line: string
  action: string
  earlier: number[]
  // Near the top of the page; a letter read a month ago leaves that place.
  fresh: boolean
}

const FRESH_DAYS = 30

export function letterCover({ due, writing, letters }: Pick<Letters, 'due' | 'writing' | 'letters'>, now = new Date()): LetterCover | null {
  const latest = letters.reduce<Letters['letters'][number] | null>((last, letter) => (last && last.year > letter.year ? last : letter), null)
  const year = writing?.year ?? due ?? latest?.year
  if (year === undefined) return null
  const earlier = letters.map((letter) => letter.year).filter((other) => other !== year).sort((a, b) => b - a)
  if (writing) return { year, line: 'Omaha is writing your letter now.', action: 'See it', earlier, fresh: true }
  if (due !== null || !latest) return { year, line: 'Omaha can look back on it with you: your businesses, your decisions, and what to learn from them.', action: 'Look back on it', earlier, fresh: true }
  const days = (now.getTime() - Date.parse(latest.writtenOn)) / 86_400_000
  return { year, line: `A letter from Omaha, ${shortDate(latest.writtenOn)}`, action: 'Read your letter', earlier, fresh: days <= FRESH_DAYS }
}

export function letterPanel({ year, line, action, earlier }: LetterCover): HTMLElement {
  return el('section', { class: 'letter-cover' },
    el('a', { class: 'letter-cover__link', href: `/letters/${year}` },
      el('span', { class: 'letter-cover__mark' }, icon(ICONS.shield, 30)),
      el('h2', {}, el('span', { class: 'letter-cover__year', text: String(year) }), ' ', el('span', { class: 'letter-cover__title', text: 'Your year as an owner' })),
      el('span', { class: 'letter-cover__line', text: line }),
      el('span', { class: 'letter-cover__action' }, action, icon(ICONS.chevronRight, 18))),
    earlier.length
      ? el('p', { class: 'letter-cover__earlier' }, 'Earlier letters', ...earlier.map((other) => el('a', { href: `/letters/${other}`, text: String(other) })))
      : '')
}
