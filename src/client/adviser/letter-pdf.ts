// The yearly letter as a PDF to hand to the share sheet, for iPhone and iPad:
// an app opened from the Home Screen has no print window there. Pure but for
// asking what the device is.
import type { LetterView } from '../shared/letters-api.js'
import { A4, textPdf, US_LETTER, type PdfColor, type PdfItem } from '../shared/pdf.js'
import { letterBlocks } from './letter-text.js'

type Letter = NonNullable<LetterView['letter']>
export interface LetterCell { label: string, value: string, tone: number }

const GAIN: PdfColor = [0.11, 0.45, 0.27]
const LOSS: PdfColor = [0.69, 0.2, 0.17]
const SMALL: PdfColor = [0.33, 0.33, 0.33]

// iPhone and iPad: a touch screen, and a browser that says whether it runs from
// the Home Screen, which only Apple's does.
export const sharesPdf = (device: { maxTouchPoints: number } = navigator): boolean => 'standalone' in device && device.maxTouchPoints > 1

// North America prints on Letter, the rest on A4.
export const paper = (language: string): { width: number, height: number } => (/-(US|CA|MX)$/i.test(language) ? US_LETTER : A4)

export function letterItems(letter: Letter, { cells, text, dated }: { cells: LetterCell[], text: string, dated: string }): PdfItem[] {
  return [
    { kind: 'text', text: `Your ${letter.year} letter`, size: 20, bold: true, withNext: true },
    ...(cells.length ? [{ kind: 'cells' as const, before: 8, cells: cells.map(({ label, value, tone }) => ({ label, value, ...(tone ? { color: tone > 0 ? GAIN : LOSS } : {}) })) }] : []),
    ...letterBlocks(text).flatMap((block, index): PdfItem[] => {
      const first = index === 0 ? 20 : 8
      if (block.kind === 'heading') return [{ kind: 'text', text: block.text, size: 14, bold: true, before: 18, withNext: true }]
      if (block.kind === 'list') return block.items.map((item, at) => ({ kind: 'text', text: item, size: 11, bullet: true, before: at ? 4 : first }))
      return [{ kind: 'text', text: block.text, size: 11, before: first }]
    }),
    { kind: 'text', text: 'Omaha', size: 12, bold: true, before: 16, withNext: true },
    { kind: 'text', text: dated, size: 9, color: SMALL, before: 8 }
  ]
}

export const letterFile = (letter: Letter, parts: { cells: LetterCell[], text: string, dated: string }, language: string): File =>
  new File([textPdf({ title: `Your ${letter.year} letter`, items: letterItems(letter, parts), page: paper(language) })], `wealthai-letter-${letter.year}.pdf`, { type: 'application/pdf' })
