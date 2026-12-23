// The sheet that shares an image card with text for a post: a preview, what
// to put on it, and ready text or your own words. Used by an asset's card
// and by a comparison's.
import { el, icon } from './dom.js'
import { ICONS } from './icons.js'
import { shareImage } from './share-image.js'
import { choiceGroup, openSheet } from './sheet.js'

export interface ShareChoice { row: HTMLElement, input: HTMLInputElement }

export function shareChoice(label: string, hint: string, checked: boolean): ShareChoice {
  const input = el('input', { type: 'checkbox', checked }) as HTMLInputElement
  return { row: el('label', { class: 'check' }, input, el('span', {}, label, el('small', { class: 'field-hint', text: hint }))), input }
}

interface ShareSheet {
  title: string
  alt: string
  // Under the ready text: where it comes from.
  readyHint: string
  choices: ShareChoice[]
  // The card and its ready text, made again whenever a choice changes.
  make: () => Promise<{ file: File, text: string }>
}

export function openShareSheet({ title, alt, readyHint, choices, make }: ShareSheet): void {
  const preview = el('div', { class: 'chart-share-preview asset-share-preview', 'aria-live': 'polite' }, el('span', { class: 'muted', text: 'Preparing preview...' }))
  const status = el('p', { class: 'field-hint', role: 'status' })
  const submit = el('button', { type: 'button', class: 'button button--primary', disabled: true }, icon(ICONS.share, 18), el('span', { text: 'Share' })) as HTMLButtonElement
  const post = el('textarea', { class: 'textarea', rows: 7, 'aria-label': 'Text for the post' }) as HTMLTextAreaElement
  const postHint = el('p', { class: 'field-hint' })
  let mode: 'ready' | 'own' = 'ready'
  let ready = ''
  let file: File | null = null
  let url = ''
  let version = 0
  const canCopy = window.isSecureContext && Boolean(navigator.clipboard)

  const showPost = (): void => {
    post.readOnly = mode === 'ready'
    if (mode === 'ready') post.value = ready
    const hint = mode === 'ready' ? readyHint : 'Your own words for the post; empty shares the image alone.'
    postHint.textContent = canCopy ? `${hint} Share copies it too: paste it if the app leaves it out.` : hint
  }

  const render = async (): Promise<void> => {
    const mine = ++version
    submit.disabled = true
    try {
      const made = await make()
      if (mine !== version) return
      file = made.file
      ready = made.text
      showPost()
      if (url) URL.revokeObjectURL(url)
      url = URL.createObjectURL(file)
      preview.replaceChildren(el('img', { src: url, alt }))
      submit.disabled = false
    } catch {
      if (mine === version) preview.replaceChildren(el('span', { class: 'field-error', text: 'The image could not be made.' }))
    }
  }
  for (const choice of choices) choice.input.addEventListener('change', () => { void render() })

  // The share menu takes the image and the text together, but some apps (X)
  // keep only the image, so the text is copied as well. Where there is no
  // share menu (a desktop, a page over plain HTTP) the image downloads and the
  // text is copied, or left selected to copy.
  submit.addEventListener('click', async () => {
    if (!file) return
    const text = post.value.trim()
    // Not awaited before sharing: the share menu must open within the tap.
    const copying = text && canCopy ? navigator.clipboard.writeText(text).then(() => true, () => false) : Promise.resolve(false)
    const result = await shareImage(file, text || undefined)
    const copied = await copying
    if (result !== 'downloaded') {
      status.textContent = copied ? 'The text is copied: paste it in the post if it is missing.' : ''
      return
    }
    if (!text) {
      status.textContent = 'Saved to your downloads.'
      return
    }
    if (copied) {
      status.textContent = 'Saved to your downloads; the text is copied.'
      return
    }
    post.focus()
    post.select()
    status.textContent = 'Saved to your downloads; copy the text from the box.'
  })

  openSheet({
    title,
    content: el('div', { class: 'share-sheet' },
      preview,
      ...choices.map((choice) => choice.row),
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
