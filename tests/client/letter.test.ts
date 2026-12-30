import assert from 'node:assert/strict'
import test from 'node:test'

import { basisLine, letterBlocks, salutation, typeset } from '../../src/client/adviser/letter-text.js'

test('a letter reads as headings, paragraphs and lists', () => {
  assert.deepEqual(letterBlocks('Dear partner,\n\n## A quiet year \nIt was.\n\n### Next\n- One\n- Two\n#5 is no heading'), [
    { kind: 'p', text: 'Dear partner,' },
    { kind: 'heading', text: 'A quiet year' },
    { kind: 'p', text: 'It was.' },
    { kind: 'heading', text: 'Next' },
    { kind: 'list', items: ['One', 'Two'] },
    { kind: 'p', text: '#5 is no heading' }
  ])
  assert.deepEqual(letterBlocks(''), [])
})

test('what the letter has to go on, in words', () => {
  const asset = { id: 1, symbol: 'AAPL' }
  assert.equal(basisLine({ holdings: 6, withoutReason: [asset], withoutValue: [], decisions: 2 }), 'A reason for 5 of your 6 holdings, and 2 decisions written down this year.')
  assert.equal(basisLine({ holdings: 1, withoutReason: [asset], withoutValue: [], decisions: 0 }), 'No reason yet for your one holding, and no decision written down this year.')
  assert.equal(basisLine({ holdings: 0, withoutReason: [], withoutValue: [], decisions: 0 }), 'You held nothing at the end of the year.')
})

test('the greeting is told from the letter only when it has a line of its own', () => {
  assert.deepEqual(salutation('Dear partner,\n\nIt was a year.'), { greeting: 'Dear partner,', rest: '\nIt was a year.' })
  assert.deepEqual(salutation('It was a year, and it ended.\nSo.'), { greeting: null, rest: 'It was a year, and it ended.\nSo.' })
  assert.deepEqual(salutation('## Heading,\nText'), { greeting: null, rest: '## Heading,\nText' })
})

test('quotes and apostrophes are typographic', () => {
  assert.equal(typeset('"No risk," it\'s the owner\'s (\'own\') rule of \'08.'), '\u201cNo risk,\u201d it\u2019s the owner\u2019s (\u2018own\u2019) rule of \u201908.')
})
