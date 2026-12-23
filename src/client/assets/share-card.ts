// Share an asset, watched or owned, as an image card of why, with text for
// a post: ready with the cashtag, or your own words. Your words and your
// value can be left out; nothing about your money is ever on it. Made in
// the browser; nothing goes through the server. instruction.md 10.3.
import { getDividendRecord, type DividendRecord } from '../shared/income-api.js'
import { getOwnerView, type OwnerView } from '../shared/owner-api.js'
import { openShareSheet, shareChoice } from '../shared/share-sheet.js'
import type { Asset } from '../shared/wealth-api.js'
import { assetCardImage } from './share-card-image.js'
import { cardContent, cashtag, postText } from './share-post.js'

export function openAssetShare(asset: Asset, held: boolean): void {
  const words = shareChoice('Include my words', asset.thesis?.trim() ? 'Why you ' + (held ? 'own it' : 'would buy it') + ', as you wrote it.' : 'Nothing written yet.', Boolean(asset.thesis?.trim()))
  const value = shareChoice('Include my value', asset.valueEstimate !== null ? 'Your value per share, against the price.' : 'No value set yet.', asset.valueEstimate !== null)
  // Off by default: the card is your case first.
  const checks = shareChoice('Include the checklist', 'How far it gets through your guide\'s two stages, and each test.', false)
  words.input.disabled = !asset.thesis?.trim()
  value.input.disabled = asset.valueEstimate === null
  const tag = cashtag(asset.symbol)
  let data: Promise<[OwnerView, DividendRecord | null]> | null = null

  openShareSheet({
    title: `Share ${asset.symbol}`,
    alt: `Preview of the card for ${asset.symbol}`,
    readyHint: `Written from the card${tag ? `, with ${tag} so X finds it` : ''}.`,
    choices: [words, value, checks],
    make: async () => {
      data ??= Promise.all([getOwnerView(asset.id), getDividendRecord(asset.id).catch(() => null)])
      const [view, record] = await data
      checks.row.hidden = !view.checklist
      const content = cardContent(asset, view, record, { held, words: words.input.checked, value: value.input.checked, checklist: checks.input.checked })
      return { file: await assetCardImage(content, asset.logo), text: postText(content) }
    }
  })
}
