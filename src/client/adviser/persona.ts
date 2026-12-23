// Omaha as a character: its greeting, what it says it sees, the
// questions an empty chat offers, and how its reading is named while it
// works. Pure, so it is tested without a page.
import type { AdviserPage } from './place.js'

export const GREETING = 'What are you weighing?'
export const THESIS_QUESTION = 'Test my reason for owning this against the business.'

export function subline(label: string): string {
  return label
    ? `You're on ${label}. I weigh it against your own rules and tell you what I think; you decide, and I never buy, sell or change anything.`
    : 'I read your portfolio as an owner of businesses, against your own rules, and tell you what I think. You decide; I never buy, sell or change anything.'
}

export function sees(amounts: boolean): string {
  return amounts ? 'Omaha sees your amounts too.' : 'Omaha sees weights and ratios, not your amounts.'
}

// Questions that ask Omaha to think, not to look up a figure the page
// already shows (docs/omaha.md). assetKind: the asset's kind on its page
// (a stock has a business to read).
export function starterQuestions(page: AdviserPage, label: string, assetKind: string | null = null): string[] {
  if (page === 'asset' && label) {
    if (assetKind === 'stock') return [`Walk the four steps for ${label}: where does it stop?`, `Make the case against ${label}.`, `If ${label} goes badly over five years, what will have gone wrong?`]
    if (assetKind === 'etf' || assetKind === 'fund') return [`What am I really owning through ${label}, and would I buy those businesses one by one?`, `Is ${label} worth its cost against an S&P 500 index fund?`, `What would make ${label} the wrong holding for me?`]
    return [`Does ${label} produce anything I can value, and what does that mean for how much I hold?`, `Make the case against owning ${label}.`, `What would a permanent loss on ${label} look like?`]
  }
  if (label) return [`Is ${label} built the way my rules say it should be?`, `Which holding in ${label} would I least want to buy again today, and why?`, `What in ${label} could lose me money for good?`]
  switch (page) {
    case 'income': return ['Which of these payouts look least safe, and why?', 'Am I leaning on one business for my income?', 'Would I own these businesses without the dividend?']
    case 'watchlist': return ['Which of these comes closest to passing all four steps?', 'Which business here would I most regret not owning, and what stops me?', 'What should I find out before owning one of these?']
    case 'holdings': return ['Make the case against my largest holding.', 'Which holding would I least want to buy again today?', 'Which of my businesses fails my own rules, and how?']
    case 'results': return ['What do my results say about my mistakes?', 'Has my trading added anything over simply holding?', 'Am I beating an S&P 500 index fund, and is it skill?']
    case 'activity': return ['Were my recent trades driven by the business or by the price?', 'What does my trading cost me, and is it worth it?', 'Which sale do I most regret, and what does it teach me?']
    default: return ['Make the case against my largest holding.', 'Where could I lose money for good?', 'Am I beating an S&P 500 index fund, and is it skill?']
  }
}

const READING: Record<string, string> = {
  portfolio: 'Reading your holdings',
  accounts: 'Reading your accounts',
  performance: 'Reading your returns',
  results: 'Reading your results',
  business: 'Reading the business',
  compare: 'Comparing the companies',
  look_through: 'Reading the earnings you own',
  income: 'Reading your income',
  watchlist: 'Reading your watchlist',
  transactions: 'Reading your trades',
  assets: 'Reading your assets',
  propose_note: 'Writing a note for you',
  propose_reason: 'Putting your answers together',
  search_web: 'Searching the web',
  findings: 'Reading what was found',
  report_text: 'Looking in the company\'s reports'
}

export const THINKING = 'Thinking it over'
export const readingLabel = (tool: string): string => READING[tool] ?? THINKING

// Privacy mode: money in Omaha's words hides like money on the page.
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
