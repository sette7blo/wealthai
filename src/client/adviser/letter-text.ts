// A letter's text as blocks, and what the page says about what it rests on.
// Pure, so it is tested without a page.
import type { LetterBasis } from '../shared/letters-api.js'
import { blocks, type Block } from './persona.js'

export type LetterBlock = Block | { kind: 'heading', text: string }

// "## " lines are headings; the rest is an answer's paragraphs and lists.
export function letterBlocks(text: string): LetterBlock[] {
  const out: LetterBlock[] = []
  let plain: string[] = []
  const flush = (): void => {
    out.push(...blocks(plain.join('\n')))
    plain = []
  }
  for (const line of text.split('\n')) {
    const heading = /^\s*#{1,4}\s+(.*\S)\s*$/.exec(line)
    if (!heading) { plain.push(line); continue }
    flush()
    out.push({ kind: 'heading', text: heading[1] })
  }
  flush()
  return out
}

// "Dear partner," on a line of its own opens the letter in larger type; one
// that opens otherwise has no such line.
export function salutation(text: string): { greeting: string | null, rest: string } {
  const found = /^\s*([^\n#*-][^\n]{0,50},)[ \t]*\n([\s\S]*)$/.exec(text)
  return found ? { greeting: found[1], rest: found[2] } : { greeting: null, rest: text }
}

// Quotes and apostrophes as a book sets them.
export const typeset = (text: string): string => text
  .replace(/(^|[\s([{\u2013\u2014-])"/gm, '$1\u201c').replace(/"/g, '\u201d')
  .replace(/(^|[\s([{\u201c\u2013\u2014])'(?!\d\ds?\b)/gm, '$1\u2018').replace(/'/g, '\u2019')

// What Omaha has to go on this year, in one sentence.
export function basisLine(basis: LetterBasis): string {
  const { holdings, decisions } = basis
  if (!holdings) return 'You held nothing at the end of the year.'
  const reasons = holdings - basis.withoutReason.length
  const decided = decisions ? `${decisions} ${decisions === 1 ? 'decision' : 'decisions'} written down this year` : 'no decision written down this year'
  return `${reasons ? `A reason for ${reasons} of your ${holdings} ${holdings === 1 ? 'holding' : 'holdings'}` : holdings === 1 ? 'No reason yet for your one holding' : `No reason yet for any of your ${holdings} holdings`}, and ${decided}.`
}
