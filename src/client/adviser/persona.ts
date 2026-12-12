// The Adviser as a character: its greeting, what it says it sees, the
// questions an empty chat offers, and how its reading is named while it
// works. Pure, so it is tested without a page.
import type { AdviserPage } from './place.js'

export const GREETING = 'What would you like to understand?'
export const THESIS_QUESTION = 'Test my reason for owning this against the business.'

export function subline(label: string): string {
  return label
    ? `You're on ${label}. I read the figures; I never buy, sell or change anything.`
    : 'I read your portfolio the way an owner of businesses would. I never buy, sell or change anything.'
}

export function sees(amounts: boolean): string {
  return amounts ? 'The Adviser sees your amounts too.' : 'The Adviser sees weights and ratios, not your amounts.'
}

// assetKind: the asset's kind on its page (a stock has a business to read).
export function starterQuestions(page: AdviserPage, label: string, assetKind: string | null = null): string[] {
  if (page === 'asset' && label) {
    if (assetKind === 'stock') return [`What does ${label} earn on its equity, and how has that moved?`, `What would make my reason for owning ${label} wrong?`, `How far is ${label}'s price from my own value?`]
    if (assetKind === 'etf' || assetKind === 'fund') return [`What am I really owning through ${label}?`, `What does ${label} cost me to hold?`, `How has ${label} done against the benchmark?`]
    return [`How large a part of my portfolio is ${label}?`, `Does ${label} produce anything I can value?`, `How has ${label} done since I bought it?`]
  }
  if (label) return [`How has ${label} done against the benchmark, year by year?`, `Where is ${label} concentrated?`, `What do I pay in fees in ${label}?`]
  switch (page) {
    case 'income': return ['Which of these payouts are covered by earnings?', 'How much of my income comes from one holding?', 'What is coming in over the next three months?']
    case 'watchlist': return ['Which of these earns the most for its price, and how steadily?', 'Which of these businesses earns the most on its equity?', 'What should I find out before owning one of these?']
    case 'holdings': return ['Which holdings have no value or reason written down?', 'How have my holdings done since I bought them?', 'Which of my businesses carry the most debt?']
    case 'results': return ['What have fees cost me each year?', 'How much of my return came from dividends?', 'How did each year compare with the benchmark?']
    case 'activity': return ['How often do I trade, and what does it cost me?', 'Have my sales been at good moments for the business?', 'What does my trading say about how long I hold?']
    default: return ['Where am I concentrated, and what am I paying in fees?', 'How have I done against the S&P 500, year by year?', 'Which of my businesses earn the most on their equity?']
  }
}

const READING: Record<string, string> = {
  portfolio: 'Reading your holdings',
  accounts: 'Reading your accounts',
  performance: 'Reading your returns',
  results: 'Reading your results',
  business: 'Reading the business',
  look_through: 'Reading the earnings you own',
  income: 'Reading your income',
  watchlist: 'Reading your watchlist',
  transactions: 'Reading your trades',
  assets: 'Reading your assets'
}

export const THINKING = 'Thinking it over'
export const readingLabel = (tool: string): string => READING[tool] ?? THINKING

// Privacy mode: money in the Adviser's words hides like money on the page.
const SYMBOL_AMOUNT = /(?:[A-Z]{1,2}\$|\$|€|£|¥)\s?-?\d[\d,]*(?:\.\d+)?(?:\s?(?:k|m|bn|million|billion|thousand)\b)?/gi
const CODE_AMOUNT = /-?\d[\d,]*(?:\.\d+)?(?:\s?(?:k|m|bn|million|billion|thousand))?\s?(?:AUD|CAD|CHF|EUR|GBP|HKD|JPY|NZD|SEK|NOK|DKK|USD)\b/g
const MASK = '•••••'

export function maskAmounts(text: string): string {
  return text.replace(SYMBOL_AMOUNT, MASK).replace(CODE_AMOUNT, MASK)
}

// An answer as blocks: paragraphs, and runs of "- " lines as lists.
export type Block = { kind: 'p', text: string } | { kind: 'list', items: string[] }

export function blocks(text: string): Block[] {
  const out: Block[] = []
  for (const line of text.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed) continue
    const item = /^[-*•]\s+(.*)$/.exec(trimmed)
    const last = out.at(-1)
    if (item) {
      if (last?.kind === 'list') last.items.push(item[1])
      else out.push({ kind: 'list', items: [item[1]] })
    } else out.push({ kind: 'p', text: trimmed })
  }
  return out
}
