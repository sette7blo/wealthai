import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

import { letterItems, paper, sharesPdf } from '../../src/client/adviser/letter-pdf.js'
import { A4, encode, textPdf, US_LETTER, wrap } from '../../src/client/shared/pdf.js'

// The server's own reader opens what the client writes.
const { pdfPages } = await import(pathToFileURL(resolve('src/server/fact-sheets/pdf-text.js')).href) as { pdfPages: (bytes: Uint8Array) => unknown }
const readBack = (bytes: Uint8Array): string => JSON.stringify(pdfPages(bytes))

const letter = { year: 2025, writtenOn: '2026-01-02', through: '2025-12-31', complete: true, record: { portfolio: 0.1, benchmark: 0.2, difference: -0.1, benchmarkSymbol: 'X', partial: false }, content: '', note: null } as unknown as Parameters<typeof letterItems>[0]

test('a letter becomes a PDF whose text can be read back', () => {
  const items = letterItems(letter, { cells: [{ label: 'Gap', value: '-10.0%', tone: -1 }], text: 'Dear partner,\n\n## A (quiet) year\nIt was café \\ calm.\n\n- One\n- Two', dated: 'Written 2 January.' })
  const text = readBack(textPdf({ title: 'Your 2025 letter', items }))
  for (const part of ['Your 2025 letter', 'Gap', '-10.0%', 'Dear partner,', 'A (quiet) year', 'café', 'One', 'Two', 'Omaha', 'Written 2 January.']) assert.ok(text.includes(part), part)
})

test('the file is well formed: every offset points at its object', () => {
  const file = new TextDecoder('latin1').decode(textPdf({ title: 'T', items: Array.from({ length: 90 }, () => ({ kind: 'text' as const, text: 'A line of words. '.repeat(12), size: 11, before: 8 })) }))
  const start = Number(/startxref\n(\d+)/.exec(file)![1])
  assert.ok(file.startsWith('xref', start))
  const offsets = [...file.slice(start).matchAll(/^(\d{10}) 00000 n /gm)].map((match) => Number(match[1]))
  offsets.forEach((offset, at) => assert.ok(file.startsWith(`${at + 1} 0 obj`, offset)))
  const pages = file.match(/\/Type \/Page /g)!.length
  assert.ok(pages > 1)
  assert.ok(file.includes(`(${pages} of ${pages}) Tj`))
  for (const [, y] of file.matchAll(/ rg [\d.]+ (-?[\d.]+) Td/g)) assert.ok(Number(y) > 25 && Number(y) < A4.height)
})

test('lines fit, long words are cut, and unknown letters degrade', () => {
  const lines = wrap('W'.repeat(100), 10, false, 200)
  assert.equal(lines.flat().length, 100)
  assert.ok(lines.every((line) => line.length * 9.44 <= 200))
  assert.deepEqual(wrap('  ', 10, false, 200), [])
  assert.equal(String.fromCharCode(...encode('Ł ć 日 ≥ 5')), '? c ? >= 5')
  assert.deepEqual(encode('€’−'), [0x80, 0x92, 0x96])
})

test('only an iPhone or iPad shares a PDF, on the paper of its region', () => {
  assert.equal(sharesPdf({ maxTouchPoints: 5, standalone: true } as { maxTouchPoints: number }), true)
  assert.equal(sharesPdf({ maxTouchPoints: 5 }), false)
  assert.equal(sharesPdf({ maxTouchPoints: 0, standalone: false } as { maxTouchPoints: number }), false)
  assert.equal(paper('en-CA'), US_LETTER)
  assert.equal(paper('fr-FR'), A4)
})
