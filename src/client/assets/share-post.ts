// What a shared asset card says, as plain values: the facts by kind and the
// ready post text. Facts and your own notes; nothing about your money.
// instruction.md 10.3.
import { money, percent } from '../shared/money.js'
import { FIGURE_SOURCES, type CheckKey, type OwnerView } from '../shared/owner-api.js'
import type { DividendRecord } from '../shared/income-api.js'
import type { Asset } from '../shared/wealth-api.js'

export interface CardFact { label: string, value: string }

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
  // How many of the checklist's tests pass, and each by a short name.
  checklist: { passed: number, total: number, tests: Array<{ label: string, passed: boolean | null }> } | null
  source: string | null
}

// The checklist's tests as short as a card needs them.
export const CARD_CHECKS: Record<CheckKey, string> = {
  earningsYield: 'Earns more than bonds',
  ownerEarningsYield: 'Owner earnings beat bonds',
  lowDebt: 'Debt below equity',
  returnOnEquity: 'Return on equity 15%+',
  returnOnAssets: 'Return on assets 7%+',
  profitable: 'Profitable every year',
  revenueGrowing: 'Revenue growing',
  buyback: 'Shares bought back'
}

const times = (value: number): string => `${value.toFixed(2)}x`

// Up to three facts: a stock's business, a fund's fee and yield; a coin none.
export function cardFacts(asset: Pick<Asset, 'kind' | 'currency' | 'mer'>, view: Pick<OwnerView, 'price' | 'figures'>, record: Pick<DividendRecord, 'years'> | null): CardFact[] {
  const facts: CardFact[] = []
  // The last full year's dividends per unit; the year under way is partial.
  const perUnit = record?.years.find((year) => !year.partial)?.perUnit ?? null
  const dividendYield = perUnit && view.price ? perUnit / view.price : null
  if (asset.kind === 'stock' && view.figures) {
    const now = view.figures.current
    const years = view.figures.years.filter((year) => year.revenue !== null)
    if (now.earningsYield !== null) facts.push({ label: 'Earnings yield', value: percent(now.earningsYield) })
    const roe = view.figures.years[0]?.returnOnEquity ?? now.returnOnEquity
    if (roe !== null) facts.push({ label: 'Return on equity', value: percent(roe) })
    const debt = view.figures.years[0]?.debtToEquity ?? now.debtToEquity
    if (debt !== null && Number.isFinite(debt)) facts.push({ label: 'Debt to equity', value: times(debt) })
    // Years come newest first.
    if (years.length >= 3 && facts.length < 3) {
      const first = years[years.length - 1]
      const last = years[0]
      if (first.revenue! > 0) facts.push({ label: `Revenue since ${first.periodEnd.slice(0, 4)}`, value: percent(last.revenue! / first.revenue! - 1, { signed: true }) })
    }
    if (dividendYield !== null && facts.length < 3) facts.push({ label: 'Dividend yield', value: percent(dividendYield) })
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
    facts: cardFacts(asset, view, record),
    checklist: options.checklist && view.checklist
      ? { passed: view.checklist.passed, total: view.checklist.tests.length, tests: view.checklist.tests.map((test) => ({ label: CARD_CHECKS[test.key], passed: test.passed })) }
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
  if (content.facts.length) parts.push(content.facts.map((fact) => `${fact.label} ${fact.value}.`).join(' '))
  parts.push('My notes, not advice.')
  return parts.join('\n\n')
}
