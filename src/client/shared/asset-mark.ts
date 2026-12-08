// An asset's logo, or its initials when it has none (an ETF, a manual asset)
// or the image fails. Logos are served by Wealthai itself, never a third party.
import { el } from './dom.js'
import type { Asset } from './wealth-api.js'

export function initials(symbol: string): string {
  const letters = symbol.replace(/[^A-Za-z0-9]/g, '')
  return (letters || '?').slice(0, 2).toUpperCase()
}

export function assetMark(asset: Pick<Asset, 'symbol' | 'logo'>, size: 'small' | 'medium' | 'large' = 'medium'): HTMLElement {
  const mark = el('span', { class: `asset-mark asset-mark--${size}`, 'aria-hidden': 'true' })
  const fallback = (): void => {
    mark.classList.add('asset-mark--initials')
    mark.replaceChildren(initials(asset.symbol))
  }
  if (!asset.logo) {
    fallback()
    return mark
  }
  const image = el('img', { src: asset.logo, alt: '', decoding: 'async' })
  image.addEventListener('error', fallback, { once: true })
  mark.append(image)
  return mark
}
