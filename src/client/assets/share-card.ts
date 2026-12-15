// Share an asset, watched or owned, as an image card of why, with text for
// a post: ready with the cashtag, or your own words. Your words and your
// value can be left out; nothing about your money is ever on it. Made in
// the browser; nothing goes through the server. instruction.md 10.3.
import { el, icon } from '../shared/dom.js'
import { ICONS } from '../shared/icons.js'
import { getDividendRecord, type DividendRecord } from '../shared/income-api.js'
import { getOwnerView, type OwnerView } from '../shared/owner-api.js'
import { shareImage } from '../shared/share-image.js'
import { choiceGroup, openSheet } from '../shared/sheet.js'
import type { Asset } from '../shared/wealth-api.js'
import { assetCardImage } from './share-card-image.js'
import { cardContent, cashtag, postText } from './share-post.js'

function check(label: string, hint: string, checked: boolean): { row: HTMLElement, input: HTMLInputElement } {
  const input = el('input', { type: 'checkbox', checked }) as HTMLInputElement
  return { row: el('label', { class: 'check' }, input, el('span', {}, label, el('small', { class: 'field-hint', text: hint }))), input }
}

export function openAssetShare(asset: Asset, held: boolean): void {
  const preview = el('div', { class: 'chart-share-preview asset-share-preview', 'aria-live': 'polite' }, el('span', { class: 'muted', text: 'Preparing preview...' }))
  const status = el('p', { class: 'field-hint', role: 'status' })
  const submit = el('button', { type: 'button', class: 'button button--primary', disabled: true }, icon(ICONS.share, 18), el('span', { text: 'Share' })) as HTMLButtonElement
  const words = check('Include my words', asset.thesis?.trim() ? 'Why you ' + (held ? 'own it' : 'would buy it') + ', as you wrote it.' : 'Nothing written yet.', Boolean(asset.thesis?.trim()))
  const value = check('Include my value', asset.valueEstimate !== null ? 'Your value per share, against the price.' : 'No value set yet.', asset.valueEstimate !== null)
  // Off by default: the card is your case first.
  const checks = check('Include the checklist', 'How far it gets through your guide\'s two stages, and each test.', false)
  words.input.disabled = !asset.thesis?.trim()
  value.input.disabled = asset.valueEstimate === null
  const tag = cashtag(asset.symbol)
  const post = el('textarea', { class: 'textarea', rows: 7, 'aria-label': 'Text for the post' }) as HTMLTextAreaElement
  const postHint = el('p', { class: 'field-hint' })
  let mode: 'ready' | 'own' = 'ready'
  let ready = ''
  let file: File | null = null
  let url = ''
  let version = 0
  let data: Promise<[OwnerView, DividendRecord | null]> | null = null

  const showPost = (): void => {
    post.readOnly = mode === 'ready'
    if (mode === 'ready') post.value = ready
    postHint.textContent = mode === 'ready'
      ? `Written from the card${tag ? `, with ${tag} so X finds it` : ''}.`
      : 'Your own words for the post; empty shares the image alone.'
  }

  const render = async (): Promise<void> => {
    const mine = ++version
    submit.disabled = true
    try {
      data ??= Promise.all([getOwnerView(asset.id), getDividendRecord(asset.id).catch(() => null)])
      const [view, record] = await data
      checks.row.hidden = !view.checklist
      const content = cardContent(asset, view, record, { held, words: words.input.checked, value: value.input.checked, checklist: checks.input.checked })
      const made = await assetCardImage(content, asset.logo)
      if (mine !== version) return
      file = made
      ready = postText(content)
      showPost()
      if (url) URL.revokeObjectURL(url)
      url = URL.createObjectURL(made)
      preview.replaceChildren(el('img', { src: url, alt: `Preview of the card for ${asset.symbol}` }))
      submit.disabled = false
    } catch {
      if (mine === version) preview.replaceChildren(el('span', { class: 'field-error', text: 'The image could not be made.' }))
    }
  }
  words.input.addEventListener('change', () => { void render() })
  value.input.addEventListener('change', () => { void render() })
  checks.input.addEventListener('change', () => { void render() })

  // The share menu takes the image and the text together; where it cannot
  // (a desktop, a page over plain HTTP) the image downloads and the text is
  // copied, or left selected to copy.
  submit.addEventListener('click', async () => {
    if (!file) return
    const text = post.value.trim()
    const result = await shareImage(file, text || undefined)
    if (result !== 'downloaded') {
      status.textContent = ''
      return
    }
    if (!text) {
      status.textContent = 'Saved to your downloads.'
      return
    }
    try {
      if (!window.isSecureContext || !navigator.clipboard) throw new Error('no clipboard')
      await navigator.clipboard.writeText(text)
      status.textContent = 'Saved to your downloads; the text is copied.'
    } catch {
      post.focus()
      post.select()
      status.textContent = 'Saved to your downloads; copy the text from the box.'
    }
  })

  openSheet({
    title: `Share ${asset.symbol}`,
    content: el('div', { class: 'share-sheet' },
      preview,
      words.row,
      value.row,
      checks.row,
      choiceGroup('Text for the post', [['ready', 'Ready text'], ['own', 'My own words']], mode, (choice) => {
        mode = choice as 'ready' | 'own'
        if (mode === 'own') post.value = ''
        showPost()
        if (mode === 'own') post.focus()
      }),
      post,
      postHint),
    footer: [status, submit],
    onClose: () => { if (url) URL.revokeObjectURL(url) }
  })
  void render()
}
