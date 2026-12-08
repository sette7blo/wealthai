// Picks the asset of a transaction: one already added, one found at Yahoo
// Finance or CoinGecko, or one described by hand. instruction.md 5.
import { el } from '../shared/dom.js'
import { ApiError } from '../shared/http.js'
import { choiceGroup, openSheet } from '../shared/sheet.js'
import { ASSET_KINDS, createAsset, listAssets, searchAssets, type Asset, type SearchResult } from '../shared/wealth-api.js'
import { errorText, field, select } from './asset-sheets.js'

type Mode = 'mine' | 'yahoo' | 'coingecko' | 'manual'

export function openAssetPicker(options: { marketData: boolean, baseCurrency: string, onPick: (asset: Asset) => void }): void {
  const content = el('div', { class: 'picker' })
  const results = el('ul', { class: 'picker-results', role: 'list' })
  const status = el('p', { class: 'field-hint', role: 'status' })
  const query = el('input', { class: 'input', type: 'search', placeholder: 'Symbol, name or ISIN', 'aria-label': 'Search', autocomplete: 'off' })
  const coinCurrency = select([['EUR', 'EUR'], ['USD', 'USD'], ['GBP', 'GBP'], ['CHF', 'CHF']], ['EUR', 'USD', 'GBP', 'CHF'].includes(options.baseCurrency) ? options.baseCurrency : 'USD')
  let mode: Mode = 'mine'
  let mine: Asset[] = []
  let timer = 0
  let dialog: HTMLDialogElement

  const pick = (asset: Asset): void => {
    dialog.close()
    options.onPick(asset)
  }

  function itemButton(title: string, sub: string, onClick: () => void): HTMLElement {
    const button = el('button', { type: 'button', class: 'picker-item' }, el('strong', { text: title }), el('small', { text: sub }))
    button.addEventListener('click', onClick)
    return el('li', {}, button)
  }

  function showMine(): void {
    const text = query.value.trim().toLowerCase()
    const found = mine.filter((asset) => !text || [asset.symbol, asset.name, asset.isin ?? '', asset.providerId].some((value) => value.toLowerCase().includes(text)))
    status.textContent = mine.length ? '' : 'No assets yet. Find one online or add one by hand.'
    results.replaceChildren(...found.slice(0, 40).map((asset) => itemButton(asset.symbol, `${asset.name} · ${asset.currency}`, () => pick(asset))))
  }

  async function add(result: SearchResult): Promise<void> {
    status.textContent = `Adding ${result.symbol}...`
    try {
      pick(await createAsset({ provider: result.provider, providerId: result.providerId, currency: result.provider === 'coingecko' ? coinCurrency.value : undefined }))
    } catch (error) {
      // Already added: use the one that exists.
      const existing = error instanceof ApiError && error.status === 409 ? mine.find((asset) => asset.provider === result.provider && asset.providerId === result.providerId) : null
      if (existing) pick(existing)
      else status.textContent = errorText(error)
    }
  }

  async function searchOnline(source: 'yahoo' | 'coingecko'): Promise<void> {
    const text = query.value.trim()
    if (!text) {
      results.replaceChildren()
      status.textContent = source === 'yahoo' ? 'Search stocks, ETFs and funds. European listings end in .DE, .AS, .L and so on.' : 'Search coins by name or ticker.'
      return
    }
    status.textContent = 'Searching...'
    try {
      const found = await searchAssets(source, text)
      if (query.value.trim() !== text || mode !== source) return
      status.textContent = found.length ? '' : 'Nothing found.'
      results.replaceChildren(...found.map((result) => itemButton(result.symbol, [result.name, result.exchange].filter(Boolean).join(' · '), () => void add(result))))
    } catch (error) {
      status.textContent = errorText(error)
    }
  }

  function manualForm(): HTMLElement {
    const symbol = el('input', { class: 'input', required: true, maxlength: 40, placeholder: 'HOUSE' })
    const name = el('input', { class: 'input', required: true, maxlength: 120, placeholder: 'Flat in Lisbon' })
    const kind = select(ASSET_KINDS, 'other')
    const currency = el('input', { class: 'input', required: true, maxlength: 3, value: options.baseCurrency })
    const message = el('p', { class: 'field-error', role: 'alert' })
    const save = el('button', { type: 'submit', class: 'button button--accent', text: 'Add asset' })
    const form = el('form', { class: 'form-grid' }, field('Symbol', symbol), field('Currency', currency), field('Name', name, undefined, true), field('Class', kind),
      el('p', { class: 'field-hint field--wide', text: 'An asset without a source is priced by hand on its page.' }), el('div', { class: 'field--wide' }, message, save))
    form.addEventListener('submit', async (event) => {
      event.preventDefault()
      save.disabled = true
      try {
        pick(await createAsset({ provider: 'manual', symbol: symbol.value, name: name.value, kind: kind.value, currency: currency.value }))
      } catch (error) {
        message.textContent = errorText(error)
        save.disabled = false
      }
    })
    return form
  }

  const searchArea = el('div', { class: 'stack' }, query, el('div', { class: 'picker-coin-currency' }, field('Price coins in', coinCurrency)), status, results)
  const body = el('div')
  function setMode(next: Mode): void {
    mode = next
    searchArea.querySelector<HTMLElement>('.picker-coin-currency')!.hidden = next !== 'coingecko'
    body.replaceChildren(next === 'manual' ? manualForm() : searchArea)
    results.replaceChildren()
    if (next === 'mine') showMine()
    else if (next !== 'manual') void searchOnline(next)
    if (next !== 'manual') query.focus()
  }
  query.addEventListener('input', () => {
    window.clearTimeout(timer)
    if (mode === 'mine') showMine()
    else if (mode !== 'manual') timer = window.setTimeout(() => void searchOnline(mode as 'yahoo' | 'coingecko'), 350)
  })

  const modes: Array<[Mode, string]> = [['mine', 'My assets'], ...(options.marketData ? [['yahoo', 'Stocks and ETFs'], ['coingecko', 'Crypto']] as Array<[Mode, string]> : []), ['manual', 'By hand']]
  content.append(choiceGroup('Where from', modes, 'mine', (value) => setMode(value as Mode)), body)
  dialog = openSheet({ title: 'Choose an asset', content })
  void listAssets().then((assets) => {
    mine = assets
    setMode('mine')
  }, (error) => { status.textContent = errorText(error) })
}
