// What is worth the owner's attention, and their limits on an asset
// (instruction.md 9.21). Shared by the Overview and the asset's page.
import { wholePercent } from './check-box.js'
import { request } from './http.js'
import { money, shortDate } from './money.js'

export type MomentKind = 'priceBelow' | 'priceAbove' | 'share' | 'reported' | 'belowValue' | 'reason' | 'value' | 'valueAge' | 'fee' | 'figures'

// below: how far the price is below the owner's value, as a fraction.
export interface MomentAsset { id: number, symbol: string, name: string, currency: string, below?: number | null }

export interface Moment {
  kind: MomentKind
  // What dismissing it names; one card can stand for several assets.
  keys: string[]
  assets: MomentAsset[]
  figures: {
    limit?: number
    price?: number | null
    weight?: number | null
    // The owner's value, and the margin of safety they want below it.
    value?: number
    margin?: number
    below?: number | null
    date?: string
    valueBefore?: boolean
    valuedOn?: string
    // The end of the last fiscal year known, or null.
    to?: string | null
  }
}

export interface AssetLimits { priceBelow: number | null, priceAbove: number | null, shareAbove: number | null }

export const listMoments = async (): Promise<Moment[]> => (await request<{ moments: Moment[] }>('/api/moments')).moments
export const dismissMoment = async (keys: string[]): Promise<Moment[]> => (await request<{ moments: Moment[] }>('/api/moments/dismiss', { method: 'POST', body: { keys } })).moments
export const getLimits = async (assetId: number): Promise<AssetLimits> => (await request<{ limits: AssetLimits }>(`/api/assets/${assetId}/limits`)).limits
export const saveLimits = async (assetId: number, limits: AssetLimits): Promise<AssetLimits> => (await request<{ limits: AssetLimits }>(`/api/assets/${assetId}/limits`, { method: 'PUT', body: limits })).limits

// The card in words, after the assets' names, which are links.
export function momentText({ kind, assets, figures }: Moment): string {
  const price = (value: number | null | undefined): string => money(value, assets[0].currency, { isPrice: true })
  // A tenth where whole numbers would read "20%, more than 20%".
  const share = (value: number): string => (Math.round(value * 100) === Math.round((figures.limit ?? 0) * 100) ? `${(value * 100).toFixed(1)}%` : wholePercent(value))
  const many = assets.length > 1
  switch (kind) {
    case 'priceBelow': return `is at ${price(figures.price)}, below the ${price(figures.limit)} you set.`
    case 'priceAbove': return `is at ${price(figures.price)}, above the ${price(figures.limit)} you set.`
    case 'share': return `is ${share(figures.weight ?? 0)} of your portfolio, more than the ${wholePercent(figures.limit ?? 0)} you set.`
    case 'reported': return `reported results on ${shortDate(figures.date)}. ${figures.valueBefore ? 'You set your value before that: is it still right?' : 'Is the business still what you bought or watch it for?'}`
    case 'belowValue': return many
      ? `are priced below your values by at least the ${wholePercent(figures.margin ?? 0)} you want.`
      : `is at ${price(figures.price)}, ${wholePercent(figures.below ?? 0)} below the ${price(figures.value)} you think it is worth. You want at least ${wholePercent(figures.margin ?? 0)}.`
    case 'reason': return many ? 'have no reason written down. Say why you own each, and what would make you sell.' : 'has no reason written down. Say why you own it, and what would make you sell.'
    case 'valueAge': return many ? 'have a value you set more than a year ago. Is each still right?' : 'has a value you set more than a year ago. Is it still right?'
    case 'value': return many ? 'have no value of yours. Set what you think a share of each is worth, to judge its price.' : 'has no value of yours. Set what you think a share is worth, to judge its price.'
    case 'fee': return many ? 'have no yearly fee set. Each fund\'s fact sheet gives its MER.' : 'has no yearly fee set. The fund\'s fact sheet gives its MER.'
    case 'figures': return many ? 'have no recent company figures. A year can be read from an annual report on each one\'s page.' : figures.to ? `has company figures only to ${shortDate(figures.to)}. A newer year can be read from an annual report on its page.` : 'has no company figures. A year can be read from an annual report on its page.'
  }
}

// What pressing Ask Omaha asks; null where the asset's page is the place.
export function momentQuestion({ kind, assets, figures }: Moment): string | null {
  if (assets.length !== 1) return null
  const { symbol } = assets[0]
  switch (kind) {
    case 'priceBelow': return `${symbol} fell below the price I asked to be told about. Has anything changed in the business, or only the price?`
    case 'priceAbove': return `${symbol} rose above the price I asked to be told about. What should I look at before doing anything?`
    case 'share': return `${symbol} is a larger share of my portfolio than I set as my limit. What should I weigh?`
    case 'reported': return `${symbol} reported results on ${figures.date}. How do they sit with why I own or watch it, and with my value?`
    case 'belowValue': return `${symbol} is priced below my value for it, by the margin I want. Go through the case, for and against, before I consider it.`
    case 'reason': return 'Help me write my reason for this one, by asking me.'
    default: return null
  }
}

// "You will be told below $150.00 or above 20% of the portfolio."
export function limitsText(limits: AssetLimits, currency: string): string {
  const parts = [
    limits.priceBelow === null ? '' : `below ${money(limits.priceBelow, currency, { isPrice: true })}`,
    limits.priceAbove === null ? '' : `above ${money(limits.priceAbove, currency, { isPrice: true })}`,
    limits.shareAbove === null ? '' : `above ${wholePercent(limits.shareAbove)} of your portfolio`
  ].filter(Boolean)
  return parts.length ? `The Overview tells you when it is ${parts.join(' or ')}. ` : ''
}
