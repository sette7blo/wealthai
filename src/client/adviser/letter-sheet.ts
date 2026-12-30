// The written letter: an ink opening with the year and Wealthai's own figures for
// it, then the text in a book face, signed. letter-pdf.ts draws the same.
import { benchmarkName } from '../shared/benchmark-name.js'
import { el, icon } from '../shared/dom.js'
import { pct } from '../shared/figures.js'
import { ICONS } from '../shared/icons.js'
import type { LetterView } from '../shared/letters-api.js'
import { privacyOn, shortDate } from '../shared/money.js'
import type { LetterCell, LetterParts } from './letter-pdf.js'
import { letterBlocks, salutation, typeset } from './letter-text.js'
import { maskAmounts } from './persona.js'

type Letter = NonNullable<LetterView['letter']>

const shown = (text: string): string => typeset(privacyOn() ? maskAmounts(text) : text)

export function drawText(target: HTMLElement, text: string): void {
  const { greeting, rest } = salutation(shown(text))
  target.replaceChildren(...(greeting ? [el('p', { class: 'letter-greeting', text: greeting })] : []),
    ...letterBlocks(rest).map((block) => (block.kind === 'list'
      ? el('ul', {}, ...block.items.map((item) => el('li', { text: item })))
      : el(block.kind === 'heading' ? 'h2' : 'p', { text: block.text }))))
}

// The year's return beside the benchmark's, as they were that day.
function recordCells(letter: Letter): LetterCell[] {
  const { portfolio, benchmark, difference, benchmarkSymbol, partial } = letter.record
  if (portfolio === null) return []
  const cell = (label: string, figure: number, toned: boolean): LetterCell =>
    ({ label, value: pct(figure, { signed: true }).textContent ?? '', tone: toned ? Math.sign(figure) : 0 })
  return [
    cell(`Your ${letter.year}${partial ? ' (part)' : letter.complete ? '' : ' to date'}`, portfolio, true),
    ...(benchmark !== null && benchmarkSymbol ? [cell(benchmarkName({ symbol: benchmarkSymbol }), benchmark, false)] : []),
    ...(difference !== null ? [cell('Gap', difference, true)] : [])
  ]
}

// Everything the letter shows, as text.
export const letterParts = (letter: Letter): LetterParts => ({
  year: letter.year,
  cells: recordCells(letter),
  text: shown(letter.content),
  written: `Written ${shortDate(letter.writtenOn)}`,
  dated: `Written ${shortDate(letter.writtenOn)} by an AI model from what Wealthai recorded${letter.complete ? '' : `, with figures to ${shortDate(letter.through)}`}. It can be wrong; the figures at the top are Wealthai\u2019s own.`
})

export function letterSheet(letter: Letter): { element: HTMLElement, redraw: () => void } {
  const text = el('div', { class: 'letter-text' })
  const redraw = (): void => drawText(text, letter.content)
  redraw()
  const { cells, written, dated } = letterParts(letter)
  const tone = (value: number): string => (value ? value > 0 ? 'letter-gain' : 'letter-loss' : '')
  const element = el('article', { class: 'panel letter letter--written' },
    el('header', { class: 'letter-opening' },
      el('div', { class: 'letter-opening__top' }, icon(ICONS.shield, 34), el('span', { text: written })),
      el('div', {}, el('p', { class: 'letter-year', text: String(letter.year) }), el('p', { class: 'letter-subtitle', text: 'Your year as an owner' })),
      cells.length ? el('dl', { class: 'letter-record' }, ...cells.map((cell) => el('div', {}, el('dt', { text: cell.label }), el('dd', { class: tone(cell.tone), text: cell.value })))) : ''),
    text,
    el('footer', { class: 'letter-end' }, el('p', { class: 'letter-signature' }, icon(ICONS.shield, 30), 'Omaha'), el('p', { class: 'letter-dated', text: dated })))
  return { element, redraw }
}
