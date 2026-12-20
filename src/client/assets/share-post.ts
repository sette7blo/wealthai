// What a shared asset card says, as plain values: the facts by kind and the
// ready post text. Facts and your own notes; nothing about your money.
// instruction.md 10.3.
import { money, percent } from '../shared/money.js'
import { wholePercent } from '../shared/check-box.js'
import { FIGURE_SOURCES, SHORT_CHECKS, STAGE_NAMES, type CheckTest, type OwnerView } from '../shared/owner-api.js'
import type { DividendRecord } from '../shared/income-api.js'
import type { Asset } from '../shared/wealth-api.js'

// `sub` is a short line under the value, such as the years an average spans.
export interface CardFact { label: string, value: string, sub?: string }

export interface CardContent {
  symbol: string
  name: string
  held: boolean
  watched: boolean
  thesis: string | null
  price: string | null
  value: string | null
  // How far the price is from your value.
  margin: { gap: string, below: boolean } | null
  facts: CardFact[]
  // How far through the funnel, and each stage's tests by a short name.
  checklist: { stages: Array<{ label: string, passed: boolean | null, tests: Array<{ label: string, passed: boolean | null, figure: string }> }> } | null
  source: string | null
}


const times = (value: number): string => `${value.toFixed(2)}x`

// A test's figure as short as the card's panel needs it: the lowest year
// for a yearly return, the bond yield beside a yield, or why it is unknown.
const CARD_UNKNOWN: Record<NonNullable<CheckTest['reason']>, string> = { bond: 'no Treasury yield', equity: 'equity below zero', financial: 'not for financials', figures: 'no figures', value: 'no value set' }
export function cardFigure(test: CheckTest): string {
  if (test.owing) return test.key === 'debt' && test.cover !== null && test.cover !== undefined ? `equity < 0, cover ${test.cover.toFixed(1)}x` : 'equity below zero'
  if (test.unreported) return `no debt figure, cover ${(test.cover ?? 0).toFixed(1)}x`
  const value = test.value ?? null
  if (value === null) return CARD_UNKNOWN[test.reason ?? 'figures']
  switch (test.key) {
    case 'earningsYield':
    case 'ownerEarningsYield': return test.against === null || test.against === undefined ? percent(value) : `${percent(value)} vs ${percent(test.against)}`
    case 'debt': return times(value)
    case 'returnOnEquity':
    case 'returnOnCapital': return test.years ? `lowest ${percent(value)}` : `${percent(value)} today`
    case 'profitable': return `${value} of ${test.years} years`
    case 'belowValue': return `${value > 0 ? `${percent(value)} below` : `${percent(-value)} above`}${test.wanted === undefined ? '' : `, want ${wholePercent(test.wanted)}`}`
  }
}

// A stock's business over the years shown, up to four facts: what it earns
// for the price (owner earnings under it), its return on equity on average,
// its debt, and how many years it made money. Not a growth rate: one from the
// first year to the last depends on the ends (Toyota's earnings fell two
// years running inside "+8.7% a year"). A fund's fee and yield, three; a coin
// none.
// With the checklist on the card, the figures its tests do not show: the
// first four known of P/E, dividend yield, the last year's margins (the
// guide's 40% gross and 15% net) and interest cover.
export function checklistFacts(view: Pick<OwnerView, 'price' | 'figures'>, record: Pick<DividendRecord, 'years'> | null): CardFact[] {
  const now = view.figures?.current
  const last = view.figures?.years[0]
  const perUnit = record?.years.find((year) => !year.partial)?.perUnit ?? null
  const known = (value: number | null | undefined): value is number => value !== null && value !== undefined && Number.isFinite(value)
  const facts: CardFact[] = []
  if (known(now?.priceEarnings)) facts.push({ label: 'P/E', value: `${now.priceEarnings.toFixed(1)}x` })
  if (perUnit && view.price) facts.push({ label: 'Dividend yield', value: percent(perUnit / view.price) })
  if (known(last?.grossMargin)) facts.push({ label: 'Gross margin', value: percent(last.grossMargin) })
  if (known(last?.netMargin)) facts.push({ label: 'Net margin', value: percent(last.netMargin) })
  if (known(last?.interestCover)) facts.push({ label: 'Interest cover', value: `${last.interestCover.toFixed(1)}x` })
  return facts.slice(0, 4)
}

export function cardFacts(asset: Pick<Asset, 'kind' | 'currency' | 'mer'>, view: Pick<OwnerView, 'price' | 'figures'>, record: Pick<DividendRecord, 'years'> | null): CardFact[] {
  const facts: CardFact[] = []
  // The last full year's dividends per unit; the year under way is partial.
  const perUnit = record?.years.find((year) => !year.partial)?.perUnit ?? null
  const dividendYield = perUnit && view.price ? perUnit / view.price : null
  if (asset.kind === 'stock' && view.figures) {
    const now = view.figures.current
    const years = view.figures.years
    if (now.earningsYield !== null) {
      facts.push({ label: 'Earnings yield', value: percent(now.earningsYield), ...(now.ownerEarningsYield !== null ? { sub: `owner earnings ${percent(now.ownerEarningsYield)}` } : {}) })
    }
    const roes = years.map((year) => year.returnOnEquity).filter((value): value is number => value !== null)
    if (roes.length >= 2) facts.push({ label: 'Return on equity', value: percent(roes.reduce((a, b) => a + b, 0) / roes.length), sub: `${roes.length}-year average` })
    else {
      const roe = roes[0] ?? now.returnOnEquity
      if (roe !== null) facts.push({ label: 'Return on equity', value: percent(roe) })
    }
    const debt = years[0]?.debtToEquity ?? now.debtToEquity
    if (debt !== null && Number.isFinite(debt)) facts.push({ label: 'Debt to equity', value: times(debt) })
    const incomes = years.map((year) => year.normalizedIncome ?? year.netIncome).filter((value): value is number => value !== null)
    if (incomes.length >= 2) facts.push({ label: 'Profitable', value: `${incomes.filter((value) => value > 0).length} of ${incomes.length} years` })
    if (dividendYield !== null && facts.length < 4) facts.push({ label: 'Dividend yield', value: percent(dividendYield) })
    return facts.slice(0, 4)
  } else if (asset.kind === 'etf' || asset.kind === 'fund') {
    if (asset.mer !== null) facts.push({ label: 'Fee a year (MER)', value: `${asset.mer.toFixed(2)}%` })
    if (dividendYield !== null) facts.push({ label: 'Dividend yield', value: percent(dividendYield) })
    if (perUnit) facts.push({ label: 'Dividends a year', value: money(perUnit, asset.currency, { isPrice: true }) })
  } else if (asset.kind !== 'crypto' && dividendYield !== null) {
    facts.push({ label: 'Dividend yield', value: percent(dividendYield) })
  }
  return facts.slice(0, 3)
}

// The card's content, with your words and your value left out on request,
// and the checklist on request.
export function cardContent(asset: Asset, view: OwnerView, record: DividendRecord | null, options: { held: boolean, words: boolean, value: boolean, checklist?: boolean }): CardContent {
  const thesis = options.words ? asset.thesis?.trim() || null : null
  const showValue = options.value && asset.valueEstimate !== null
  const margin = showValue ? view.marginOfSafety : null
  return {
    symbol: asset.symbol,
    name: asset.name,
    held: options.held,
    watched: asset.watched,
    thesis,
    price: view.price === null ? null : money(view.price, asset.currency, { isPrice: true }),
    value: showValue ? money(asset.valueEstimate, asset.currency, { isPrice: true }) : null,
    margin: margin === null ? null : { gap: percent(Math.abs(margin)), below: margin >= 0 },
    // With the checklist, its tests carry the usual facts: others instead.
    facts: options.checklist && view.checklist ? checklistFacts(view, record) : cardFacts(asset, view, record),
    checklist: options.checklist && view.checklist
      ? {
          stages: view.checklist.stages.map((stage) => ({ label: STAGE_NAMES[stage.key], passed: stage.passed, tests: stage.tests.map((test) => ({ label: test.key === 'belowValue' ? 'Below my value' : SHORT_CHECKS[test.key], passed: test.passed, figure: cardFigure(test) })) }))
        }
      : null,
    source: asset.kind === 'stock' && view.figures ? FIGURE_SOURCES[view.figures.source] : null
  }
}

// X finds a post by its cashtag: the ticker without its exchange suffix, letters only.
export function cashtag(symbol: string): string | null {
  const root = symbol.split(/[.:-]/)[0]
  return /^[A-Za-z]{1,6}$/.test(root) ? `$${root.toUpperCase()}` : null
}

export function postText(content: CardContent): string {
  const tag = cashtag(content.symbol)
  const who = tag ? `${tag} (${content.name})` : `${content.symbol} (${content.name})`
  const parts = [`${who}: ${content.held ? 'why I own it' : 'why I would buy it'}.`]
  if (content.thesis) parts.push(content.thesis)
  const prices = [
    content.price ? `Price ${content.price}.` : '',
    content.value ? `My value ${content.value}${content.margin ? `: the price is ${content.margin.gap} ${content.margin.below ? 'below' : 'above'} it` : ''}.` : ''
  ].filter(Boolean).join(' ')
  if (prices) parts.push(prices)
  if (content.facts.length) parts.push(content.facts.map((fact) => `${fact.label} ${fact.value}${fact.sub ? ` (${fact.sub})` : ''}.`).join(' '))
  parts.push('My notes, not advice.')
  return parts.join('\n\n')
}
