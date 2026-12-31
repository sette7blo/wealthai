// What the AI's requests cost, in words. Pure, so it is tested without a page.
import type { AnswerUsage, UsageMonth } from './adviser-api.js'

export function usd(value: number): string {
  if (value > 0 && value < 0.01) return 'less than US$0.01'
  return `US$${value.toFixed(2)}`
}

export function tokens(count: number): string {
  if (count < 1000) return `${count} tokens`
  if (count < 999_500) return `${Math.round(count / 1000)}k tokens`
  return `${(count / 1e6).toFixed(1)}M tokens`
}

const plural = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`

// "US$0.08, 42k tokens, 2 web searches"
export function usageLine(usage: AnswerUsage): string {
  const parts = [
    ...(usage.costUsd === null ? [] : [usd(usage.costUsd)]),
    tokens(usage.input + usage.output),
    ...(usage.searches ? [plural(usage.searches, 'web search', 'web searches')] : [])
  ]
  return `${usage.complete ? '' : 'At least '}${parts.join(', ')}`
}

const PURPOSES: Record<string, string> = { answer: 'answers', search: 'web searches', news: 'news ahead of time', letter: 'yearly letter', report: 'company reports', 'fact-sheet': 'fact sheets' }

export function monthLines(month: UsageMonth, label: string): string[] {
  if (!month.requests) return [`${label}: nothing yet.`]
  const amount = (row: { costUsd: number | null, input: number, output: number }): string => (row.costUsd === null ? tokens(row.input + row.output) : usd(row.costUsd))
  const lines = [`${label}: ${amount(month)}${month.purposes.length > 1 ? ` (${month.purposes.map((row) => `${PURPOSES[row.purpose] ?? row.purpose} ${amount(row)}`).join(', ')})` : ''}.`]
  if (month.unknown && month.costUsd !== null) lines.push(`${plural(month.unknown, 'request was', 'requests were')} stopped or gave no cost, and ${month.unknown === 1 ? 'is' : 'are'} not in it.`)
  return lines
}
