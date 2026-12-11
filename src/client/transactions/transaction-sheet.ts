// Add or edit one transaction. The fields follow the type: a trade has units
// and a price, a dividend an amount and the tax withheld, a split a ratio.
// A dividend's amount is before tax: typing what was received works out the
// tax withheld, and the other way round.
import { openAssetPicker } from '../assets/asset-picker.js'
import { errorText, field, select } from '../assets/asset-sheets.js'
import { currencySelect } from '../shared/currency-select.js'
import { el, icon } from '../shared/dom.js'
import { ICONS } from '../shared/icons.js'
import { openSheet } from '../shared/sheet.js'
import { createTransaction, deleteTransaction, TYPE_LABELS, updateTransaction, type Account, type Asset, type Transaction, type TransactionType } from '../shared/wealth-api.js'

const TRADES: TransactionType[] = ['buy', 'sell', 'transfer_in', 'transfer_out', 'reward']
const WITH_ASSET: TransactionType[] = [...TRADES, 'split', 'dividend']
const WITHHELD: TransactionType[] = ['dividend', 'interest']

export interface SheetOptions {
  accounts: Account[]
  assets: Map<number, Asset>
  baseCurrency: string
  marketData: boolean
  transaction?: Transaction
  // A suggested dividend fills the rest too.
  preset?: { accountId?: number, assetId?: number, type?: TransactionType, date?: string, amount?: number, fee?: number, currency?: string }
  onSaved: () => void
}

const number = (attributes: Record<string, string | number> = {}): HTMLInputElement =>
  el('input', { class: 'input', type: 'number', step: 'any', min: 0, inputmode: 'decimal', ...attributes })

export function openTransactionSheet(options: SheetOptions): void {
  const existing = options.transaction
  const today = new Date().toISOString().slice(0, 10)
  const open = options.accounts.filter((account) => !account.archived || account.id === existing?.accountId)
  const type = select(Object.entries(TYPE_LABELS) as Array<[string, string]>, existing?.type ?? options.preset?.type ?? 'buy')
  const account = select(open.map((entry) => [String(entry.id), entry.name]), String(existing?.accountId ?? options.preset?.accountId ?? open[0]?.id ?? ''))
  const date = el('input', { class: 'input', type: 'date', required: true, max: today, value: existing?.date ?? options.preset?.date ?? today })
  const quantityInput = number({ value: existing && existing.type !== 'split' ? existing.quantity : '' })
  const ratio = number({ value: existing?.type === 'split' ? existing.quantity : '', placeholder: '2 for a two-for-one split' })
  const price = number({ value: existing?.price || '' })
  const fee = number({ value: existing?.fee || options.preset?.fee || '', placeholder: '0' })
  const amount = number({ value: existing?.amount || options.preset?.amount || '' })
  const received = number({ placeholder: '0' })
  const currency = currencySelect(existing?.currency ?? options.preset?.currency ?? '', { empty: 'The account\'s currency' })
  const note = el('input', { class: 'input', maxlength: 500, value: existing?.note ?? '' })
  const total = el('p', { class: 'tx-sheet-total num', 'aria-live': 'polite' })
  // A sale shows why the asset was bought, written on its page.
  const thesis = el('p', { class: 'tx-sheet-thesis', hidden: true })
  const message = el('p', { class: 'field-error', role: 'alert' })

  let asset: Asset | null = existing?.assetId ? options.assets.get(existing.assetId) ?? null : options.preset?.assetId ? options.assets.get(options.preset.assetId) ?? null : null
  const assetButton = el('button', { type: 'button', class: 'input tx-asset-button' })
  const drawAsset = (): void => {
    assetButton.replaceChildren(asset ? el('span', {}, el('strong', { text: asset.symbol }), ` ${asset.name} · ${asset.currency}`) : el('span', { class: 'muted', text: 'Choose an asset' }), icon(ICONS.chevronRight, 16))
  }
  assetButton.addEventListener('click', () => openAssetPicker({ marketData: options.marketData, baseCurrency: options.baseCurrency, onPick: (picked) => {
    asset = picked
    options.assets.set(picked.id, picked)
    drawAsset()
    update()
  } }))
  drawAsset()

  const fields = {
    asset: field('Asset', assetButton, undefined, true),
    quantity: field('Units', quantityInput),
    price: field('Price per unit', price),
    fee: field('Fee', fee),
    ratio: field('Split ratio', ratio, 'New units for each old one: 2 doubles them, 0.1 is a one-for-ten reverse split.', true),
    amount: field('Amount', amount),
    received: field('Received', received, 'What landed in your account. The tax withheld is the difference.'),
    withheld: field('Tax withheld', fee),
    currency: field('Currency', currency)
  }

  function update(): void {
    const t = type.value as TransactionType
    const trade = TRADES.includes(t)
    fields.asset.hidden = !WITH_ASSET.includes(t)
    fields.quantity.hidden = !trade
    fields.price.hidden = !trade
    fields.price.querySelector('.field-label')!.textContent = `${t === 'transfer_in' || t === 'reward' ? 'Value per unit' : 'Price per unit'}${asset ? `, ${asset.currency}` : ''}`
    fields.fee.hidden = !trade
    fields.ratio.hidden = t !== 'split'
    fields.amount.hidden = trade || t === 'split'
    fields.withheld.hidden = !WITHHELD.includes(t)
    fields.received.hidden = !WITHHELD.includes(t)
    fields.amount.querySelector('.field-label')!.textContent = WITHHELD.includes(t) ? 'Amount before tax' : 'Amount'
    fields.currency.hidden = trade || t === 'split'
    thesis.hidden = !(t === 'sell' && asset?.thesis)
    thesis.textContent = asset?.thesis ? `Why you own it: ${asset.thesis}` : ''
    // The fee input lives in two fields; put it where this type shows it.
    if (WITHHELD.includes(t)) fields.withheld.insertBefore(fee, fields.withheld.querySelector('.field-hint'))
    else fields.fee.append(fee)
    const units = Number(quantityInput.value) || 0
    const unitPrice = Number(price.value) || 0
    const cost = Number(fee.value) || 0
    total.textContent = trade && units && unitPrice
      ? `${t === 'sell' ? 'You receive' : t === 'buy' ? 'You pay' : 'Value'} ${(units * unitPrice + (t === 'buy' ? cost : t === 'sell' ? -cost : 0)).toLocaleString(undefined, { maximumFractionDigits: 2 })}${asset ? ` ${asset.currency}` : ''}`
      : ''
  }
  for (const input of [type, quantityInput, price, fee]) input.addEventListener('input', update)

  // Before tax = received + withheld: the field you did not type follows.
  const round = (value: number): string => String(Math.round(value * 100) / 100)
  const fillReceived = (): void => {
    if (amount.value === '') return
    received.value = round(Math.max(0, Number(amount.value) - (Number(fee.value) || 0)))
  }
  received.addEventListener('input', () => {
    if (!WITHHELD.includes(type.value as TransactionType) || amount.value === '' || received.value === '') return
    fee.value = round(Math.max(0, Number(amount.value) - Number(received.value)))
  })
  fee.addEventListener('input', () => { if (WITHHELD.includes(type.value as TransactionType)) fillReceived() })
  amount.addEventListener('input', fillReceived)
  fillReceived()

  const form = el('form', { class: 'form-grid', id: 'tx-form' },
    field('Type', type), field('Account', account),
    fields.asset, thesis, field('Date', date), fields.quantity, fields.price, fields.fee, fields.ratio, fields.amount, fields.received, fields.withheld, fields.currency,
    field('Note', note, undefined, true), el('div', { class: 'field--wide' }, total, message))
  const save = el('button', { type: 'submit', class: 'button button--accent', form: 'tx-form', text: existing ? 'Save' : 'Add' })
  const footer: HTMLElement[] = [save]
  if (existing) {
    const remove = el('button', { type: 'button', class: 'button button--danger' }, icon(ICONS.trash, 16), 'Delete')
    remove.addEventListener('click', async () => {
      if (!window.confirm('Delete this transaction? Holdings and results are worked out again without it.')) return
      try {
        await deleteTransaction(existing.id)
        dialog.close()
        options.onSaved()
      } catch (error) {
        message.textContent = errorText(error)
      }
    })
    footer.unshift(remove)
  }
  const dialog = openSheet({ title: existing ? 'Edit transaction' : 'Add a transaction', content: form, footer })
  update()

  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    const t = type.value as TransactionType
    if (WITH_ASSET.includes(t) && !asset) {
      message.textContent = 'Choose an asset first.'
      return
    }
    const body: Record<string, unknown> = { type: t, accountId: Number(account.value), date: date.value, note: note.value || null }
    if (WITH_ASSET.includes(t)) body.assetId = asset!.id
    else body.assetId = null
    if (TRADES.includes(t)) Object.assign(body, { quantity: quantityInput.value, price: price.value || 0, fee: fee.value || 0 })
    else if (t === 'split') body.quantity = ratio.value
    else {
      if (WITHHELD.includes(t) && received.value !== '' && Number(received.value) > Number(amount.value)) {
        message.textContent = 'Received is more than the amount before tax. Put the larger figure in the amount.'
        return
      }
      Object.assign(body, { amount: amount.value, fee: WITHHELD.includes(t) ? fee.value || 0 : 0, currency: currency.value || undefined })
    }
    save.disabled = true
    message.textContent = ''
    try {
      if (existing) await updateTransaction(existing.id, body)
      else await createTransaction(body)
      dialog.close()
      options.onSaved()
    } catch (error) {
      message.textContent = errorText(error)
      save.disabled = false
    }
  })
}
