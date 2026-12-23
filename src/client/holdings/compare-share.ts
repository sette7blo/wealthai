// Share a comparison as an image card with text for a post. Your value and
// your tests are off until you add them. instruction.md 10.12.
import { cashtag } from '../assets/share-post.js'
import type { Comparison } from '../shared/compare-api.js'
import { openShareSheet, shareChoice } from '../shared/share-sheet.js'
import type { Asset } from '../shared/wealth-api.js'
import { compareCardImage } from './compare-card-image.js'
import { compareCard, comparePost } from './compare-card.js'

export function openCompareShare(comparison: Comparison, assets: Asset[]): void {
  const { companies } = comparison
  const valued = companies.some((company) => company.marginOfSafety !== null)
  const value = shareChoice('Include my value', valued ? 'How far each price is from what you think a share is worth.' : 'No value set yet.', false)
  value.input.disabled = !valued
  const tests = shareChoice('Include my tests', 'How many of your tests each one passes.', false)
  tests.row.hidden = !companies.some((company) => company.checklist)
  const logos = companies.map((company) => assets.find((asset) => asset.id === company.assetId)?.logo ?? null)
  const names = companies.map((company) => company.symbol).join(', ')
  openShareSheet({
    title: 'Share the comparison',
    alt: `Preview of the card comparing ${names}`,
    readyHint: `Written from the card${companies.some((company) => cashtag(company.symbol)) ? ', with cashtags so X finds it' : ''}.`,
    choices: [value, tests],
    make: async () => {
      const card = compareCard(comparison, { value: value.input.checked, tests: tests.input.checked })
      return { file: await compareCardImage(card, logos), text: comparePost(card) }
    }
  })
}
