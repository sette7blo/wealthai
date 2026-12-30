import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

import { letterPages, paper, sharesPdf, type LetterFonts, type LetterParts } from '../../src/client/adviser/letter-pdf.js'
import { A4, encode, measure, pdfFile, pdfFont, US_LETTER, wrap, type FontMeasures } from '../../src/client/shared/pdf.js'

// The server's own reader opens what the client writes.
const { pdfPages } = await import(pathToFileURL(resolve('src/server/fact-sheets/pdf-text.js')).href) as { pdfPages: (bytes: Uint8Array) => unknown }

const measures = JSON.parse(readFileSync('public/fonts/letter-fonts.json', 'utf8')) as Record<string, FontMeasures>
const fonts = Object.fromEntries(Object.entries(measures).map(([face, about]) => [face, pdfFont(about, readFileSync(`public/fonts/letter-${face}.ttf`))])) as LetterFonts
const style = { font: fonts.text, size: 10, color: '#000000' }
const parts = (text: string): LetterParts => ({ year: 2025, cells: [{ label: 'Gap', value: '-10.0%', tone: -1 }], text, written: 'Written 2 January', dated: 'Dated note.' })

test('a letter becomes a PDF whose text can be read back', () => {
  const file = pdfFile('T', letterPages(parts('Dear partner,\n\n## A (quiet) year\nIt was caf\u00e9 \\ calm.\n\n- One\n- Two'), fonts, A4))
  const text = JSON.stringify(pdfPages(file)).replace(/\s+/g, '')
  for (const part of ['2025', 'Gap', '-10.0%', 'Dearpartner,', 'A(quiet)year', 'caf\u00e9', 'One', 'Two', 'Omaha', 'Datednote.']) assert.ok(text.includes(part), part)
})

test('every offset points at its object, and nothing falls off a page', () => {
  const section = `## A heading long enough to take several lines beside its text\n${'A line of words. '.repeat(30)}\n\n- ${'Point. '.repeat(20)}\n`
  const pages = letterPages(parts(section.repeat(12)), fonts, US_LETTER)
  const file = new TextDecoder('latin1').decode(pdfFile('T', pages))
  const start = Number(/startxref\n(\d+)/.exec(file)![1])
  assert.ok(file.startsWith('xref', start))
  const offsets = [...file.slice(start).matchAll(/^(\d{10}) 00000 n /gm)].map((match) => Number(match[1]))
  offsets.forEach((offset, at) => assert.ok(file.startsWith(`${at + 1} 0 obj`, offset)))
  assert.ok(pages.length > 3)
  for (const page of pages) {
    const places = page.commands.flatMap((command) => { const found = / rg (-?[\d.]+) (-?[\d.]+) Td/.exec(command); return found ? [[Number(found[1]), Number(found[2])]] : [] })
    for (const [x, y] of places) assert.ok(x >= 48 && x < US_LETTER.width && y >= 36 && y < US_LETTER.height)
    // No two pieces of text on the same spot.
    assert.equal(new Set(places.map(String)).size, places.length)
  }
})

test('lines fit, kerning counts, long words are cut, and unknown letters degrade', () => {
  const lines = wrap('W'.repeat(100), style, 200)
  assert.equal(lines.flat().length, 100)
  assert.ok(lines.every((line) => measure(line, style) <= 200))
  assert.deepEqual(wrap('  ', style, 200), [])
  assert.ok(measure(encode('To'), style) < measure(encode('T'), style) + measure(encode('o'), style))
  assert.equal(String.fromCharCode(...encode('\u0141 \u0107 \u65e5 \u2265 5')), '? c ? >= 5')
  assert.deepEqual(encode('\u20ac\u2019\u2212'), [0x80, 0x92, 0x96])
})

test('only an iPhone or iPad shares a PDF, on the paper of its region', () => {
  assert.equal(sharesPdf({ maxTouchPoints: 5, standalone: true } as { maxTouchPoints: number }), true)
  assert.equal(sharesPdf({ maxTouchPoints: 5 }), false)
  assert.equal(sharesPdf({ maxTouchPoints: 0, standalone: false } as { maxTouchPoints: number }), false)
  assert.equal(paper('en-CA'), US_LETTER)
  assert.equal(paper('fr-FR'), A4)
})
