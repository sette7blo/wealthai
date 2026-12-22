// Omaha's yearly letters (instruction.md 9.19). Shared, so the Overview can
// say one is due without importing Omaha's pages.
import { request } from './http.js'

// Wealthai's own figures for the year, as they were when it was written.
export interface LetterRecord {
  portfolio: number | null
  benchmark: number | null
  difference: number | null
  benchmarkSymbol: string | null
  // The portfolio began during that year.
  partial: boolean
}

export interface LetterEntry {
  year: number
  writtenOn: string
  // The last day its figures cover; complete when that is the year's end.
  through: string
  complete: boolean
  record: LetterRecord
}

export interface LetterWriting { year: number, text: string, elapsedMs: number }

export interface Letters {
  letters: LetterEntry[]
  writable: number | null
  due: number | null
  ready: boolean
  writing: LetterWriting | null
  failed: { year: number, error: string } | null
}

export interface LetterBasis {
  holdings: number
  withoutReason: Array<{ id: number, symbol: string }>
  withoutValue: Array<{ id: number, symbol: string }>
  decisions: number
}

export interface LetterView {
  year: number
  letter: (LetterEntry & { content: string, note: string | null }) | null
  writable: boolean
  ready: boolean
  span: { from: string, to: string, complete: boolean } | null
  basis: LetterBasis | null
  writing: LetterWriting | null
  failed: string | null
}

export const listLetters = (): Promise<Letters> => request('/api/adviser/letters')
export const getLetter = (year: number): Promise<LetterView> => request(`/api/adviser/letters/${year}`)
export const writeLetter = (year: number, note: string): Promise<{ writing: LetterWriting | null }> => request(`/api/adviser/letters/${year}`, { method: 'POST', body: { note } })
export const stopLetter = (year: number): Promise<void> => request(`/api/adviser/letters/${year}/writing`, { method: 'DELETE' })
export const deleteLetter = (year: number): Promise<void> => request(`/api/adviser/letters/${year}`, { method: 'DELETE' })
