// What a shared comparison says, as plain values: a few of the page's rows
// and the ready post text. Public figures, and your value and tests only on
// request; nothing about your money. instruction.md 10.12.
import { cashtag } from '../assets/share-post.js'
import { bestOf, type ComparedCompany, type Comparison } from '../shared/compare-api.js'
import { percent } from '../shared/money.js'
import { groups, type Row } from './compare-rows.js'

export interface CardCell { text: string, sub: string | null, best: boolean }
export interface CardRow { label: string, cells: CardCell[] }
export interface CompareCard {
  // What the averages span.
  span: string
  companies: Array<{ symbol: string, name: string }>
  groups: Array<{ label: string, rows: CardRow[] }>
}

// The rows a card shows, then those that take the place of one no company
// has. No growth rate: from a poor first year it flatters, and a card has
// no room to say so.
const BUSINESS = { first: ['returnOnEquity', 'returnOnCapital', 'grossMargin', 'netMargin', 'debtToEquity'], spare: ['interestCover'] }
const PRICE = { first: ['priceEarnings', 'ownerEarningsYield'], spare: ['earningsYield'] }

const knownBy = (row: Row, companies: ComparedCompany[]): number => companies.filter((company) => row.value(company) !== null).length

export function pickRows(rows: Row[], { first, spare }: { first: string[], spare: string[] }, companies: ComparedCompany[]): Row[] {
  const kept = first.filter((key) => rows.some((row) => row.key === key && knownBy(row, companies) > 0))
  const extra = spare.filter((key) => rows.some((row) => row.key === key && knownBy(row, companies) > 1)).slice(0, first.length - kept.length)
  return rows.filter((row) => kept.includes(row.key) || extra.includes(row.key))
}

const SPREADS = ['returnOnEquity', 'returnOnCapital', 'grossMargin', 'netMargin'] as const

function valueCell(company: ComparedCompany): string {
  const margin = company.marginOfSafety
  return margin === null ? '—' : `${percent(Math.abs(margin))} ${margin >= 0 ? 'below' : 'above'}`
}

// Passed of all of them; an unknown test is said, not counted as failed.
function testsCell(company: ComparedCompany): CardCell {
  const tests = company.checklist?.stages.flatMap((stage) => stage.tests) ?? []
  const unknown = tests.filter((test) => test.passed === null).length
  return { text: tests.length ? `${tests.filter((test) => test.passed === true).length} of ${tests.length}` : '—', sub: unknown ? `${unknown} unknown` : null, best: false }
}

export function compareCard({ years, companies }: Comparison, options: { value: boolean, tests: boolean }): CompareCard {
  const [business, price] = groups(years.length).map(([, rows]) => rows)
  const cardRow = (row: Row): CardRow => {
    const best = row.better ? bestOf(companies.map(row.value), row.better) : []
    const spread = SPREADS.find((key) => key === row.key)
    return {
      label: row.label,
      cells: companies.map((company, i) => {
        // An average over fewer years than the card says; else, for the
        // return on equity, its lowest year.
        const found = spread ? company[spread] : null
        const sub = !found ? null
          : found.years < years.length ? `${found.years} ${found.years === 1 ? 'year' : 'years'}`
            : spread === 'returnOnEquity' && found.years > 1 ? `lowest ${percent(found.lowest)}` : null
        return { text: row.text(company), sub, best: best[i] ?? false }
      })
    }
  }
  const mine: CardRow[] = []
  if (options.value) {
    const best = bestOf(companies.map((company) => company.marginOfSafety), 'high')
    mine.push({ label: 'Price against my value', cells: companies.map((company, i) => ({ text: valueCell(company), sub: null, best: best[i] })) })
  }
  if (options.tests) mine.push({ label: 'My tests passed', cells: companies.map(testsCell) })
  return {
    span: !years.length ? 'Today\'s figures' : years.length === 1 ? `Fiscal ${years[0]}` : `Averages over fiscal ${years[0]} to ${years.at(-1)}`,
    companies: companies.map(({ symbol, name }) => ({ symbol, name })),
    groups: [
      { label: 'The business', rows: pickRows(business, BUSINESS, companies).map(cardRow) },
      { label: 'The price', rows: pickRows(price, PRICE, companies).map(cardRow) },
      { label: 'My view', rows: mine }
    ].filter((group) => group.rows.length)
  }
}

const listed = (names: string[]): string => `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`

// Short, for the image carries the figures: who, then what the business
// earns and what it costs.
export function comparePost(card: CompareCard): string {
  const rows = card.groups.flatMap((group) => group.rows)
  const averaged = card.span.startsWith('Averages')
  const lines = ['Return on equity', 'Price to earnings'].flatMap((label) => {
    const row = rows.find((entry) => entry.label === label)
    return row ? [`${averaged && label === 'Return on equity' ? 'Average return on equity' : label}: ${card.companies.map((company, i) => `${company.symbol} ${row.cells[i].text === '—' ? 'unknown' : row.cells[i].text}`).join(', ')}.`] : []
  })
  return [`${listed(card.companies.map((company) => cashtag(company.symbol) ?? company.name))} side by side.`, lines.join('\n'), `${card.span}. My notes, not advice.`].filter(Boolean).join('\n\n')
}
