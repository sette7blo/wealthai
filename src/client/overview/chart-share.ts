// Share the Overview's chart as an image, as Setrai's body share: a preview
// and the options, starting from what the panel shows. Amounts are off by
// default and kept off in privacy mode; Growth has none. instruction.md 10.1.
import { el, icon } from '../shared/dom.js'
import { ICONS } from '../shared/icons.js'
import { privacyOn } from '../shared/money.js'
import { shareImage } from '../shared/share-image.js'
import { choiceGroup, openSheet } from '../shared/sheet.js'
import { getHistory, type History, type HistoryRange } from '../shared/wealth-api.js'
import { chartImage, type ChartMode } from './chart-image.js'

const RANGES: Array<[HistoryRange, string]> = [['1m', '1M'], ['ytd', 'YTD'], ['1y', '1Y'], ['max', 'Max']]

export function shareIcon(label: string): HTMLButtonElement {
  return el('button', { type: 'button', class: 'icon-button share-button', 'aria-label': label, title: label }, icon(ICONS.share, 18)) as HTMLButtonElement
}

function check(label: string, hint: string, checked: boolean, disabled = false): { row: HTMLElement, input: HTMLInputElement, hint: HTMLElement } {
  const input = el('input', { type: 'checkbox', checked, disabled }) as HTMLInputElement
  const small = el('small', { class: 'field-hint', text: hint })
  return { row: el('label', { class: 'check' }, input, el('span', {}, label, small)), input, hint: small }
}

export function openChartShare(start: { mode: ChartMode, range: HistoryRange, account: number | null, accountName: string | null }): void {
  const locked = privacyOn()
  const state = { mode: start.mode, range: start.range }
  const loaded = new Map<HistoryRange, Promise<History>>()
  const history = (range: HistoryRange): Promise<History> => {
    if (!loaded.has(range)) loaded.set(range, getHistory(range, start.account))
    return loaded.get(range) as Promise<History>
  }
  const preview = el('div', { class: 'chart-share-preview', 'aria-live': 'polite' }, el('span', { class: 'muted', text: 'Preparing preview...' }))
  const status = el('p', { class: 'field-hint', role: 'status' })
  const submit = el('button', { type: 'button', class: 'button button--primary', disabled: true }, icon(ICONS.share, 18), el('span', { text: 'Share image' })) as HTMLButtonElement
  const compare = check('Compare with the benchmark', 'Its line next to yours.', true)
  const amounts = check('Include amounts', locked ? 'Off while amounts are hidden on this device.' : 'The value and the gain in money; off, percentages only.', false, locked)
  let file: File | null = null
  let url = ''
  let version = 0

  const render = async (): Promise<void> => {
    const mine = ++version
    submit.disabled = true
    amounts.row.hidden = state.mode !== 'value'
    try {
      const data = await history(state.range)
      compare.row.hidden = !data.benchmark
      const made = await chartImage({ history: data, mode: state.mode, accountName: start.accountName, benchmark: compare.input.checked, amounts: state.mode === 'value' && amounts.input.checked })
      if (mine !== version) return
      file = made
      if (url) URL.revokeObjectURL(url)
      url = URL.createObjectURL(made)
      preview.replaceChildren(el('img', { src: url, alt: 'Preview of the chart image' }))
      submit.disabled = false
    } catch {
      if (mine === version) preview.replaceChildren(el('span', { class: 'field-error', text: 'The image could not be made.' }))
    }
  }
  compare.input.addEventListener('change', () => { void render() })
  amounts.input.addEventListener('change', () => { void render() })
  submit.addEventListener('click', async () => {
    if (!file) return
    status.textContent = (await shareImage(file)) === 'downloaded' ? 'Saved to your downloads.' : ''
  })

  openSheet({
    title: 'Share the chart',
    content: el('div', { class: 'share-sheet' },
      preview,
      choiceGroup('View', [['growth', 'Growth'], ['value', 'Value']], state.mode, (value) => { state.mode = value as ChartMode; void render() }),
      choiceGroup('Range', RANGES, state.range, (value) => { state.range = value as HistoryRange; void render() }),
      compare.row,
      amounts.row),
    footer: [status, submit],
    onClose: () => { if (url) URL.revokeObjectURL(url) }
  })
  void render()
}
