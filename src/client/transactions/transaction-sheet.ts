// Add or edit one transaction. The fields follow the type: a trade has units
// and a price, a dividend an amount and the tax withheld, a split a ratio.
// A dividend's amount is before tax: typing what was received works out the
// tax withheld, and the other way round.
import { openAssetPicker } from '../assets/asset-picker.js'
import { errorText, field, select } from '../assets/asset-sheets.js'
import { decisionsFor, listDecisions, type Decision } from '../shared/decisions-api.js'
import { currencySelect } from '../shared/currency-select.js'
import { el, icon } from '../shared/dom.js'
import { ICONS } from '../shared/icons.js'
import { heldFor, heldSince } from './held-since.js'
import { shortDate } from '../shared/money.js'
import { openSheet } from '../shared/sheet.js'
import { createTransaction, deleteTransaction, listTransactions, TYPE_LABELS, updateTransaction, type Account, type Asset, type Transaction, type TransactionType } from '../shared/wealth-api.js'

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
  preset?: { accountId?: number, assetId?: number, type?: TransactionType, date?: string, amount?: number, fee?: number, currency?: string, quantity?: number, decisionId?: number }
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
  const quantityInput = number({ value: existing && existing.type !== 'split' ? existing.quantity : options.preset?.quantity ?? '' })
  const ratio = number({ value: existing?.type === 'split' ? existing.quantity : '', placeholder: '2 for a two-for-one split' })
  const price = number({ value: existing?.price || '' })
  const fee = number({ value: existing?.fee || options.preset?.fee || '', placeholder: '0' })
  const amount = number({ value: existing?.amount || options.preset?.amount || '' })
  const received = number({ placeholder: '0' })
  const currency = currencySelect(existing?.currency ?? options.preset?.currency ?? '', { empty: 'The account\'s currency' })
  const note = el('input', { class: 'input', maxlength: 500, value: existing?.note ?? '' })
  const total = el('p', { class: 'tx-sheet-total num', 'aria-live': 'polite' })
  // A sale shows how long the units were held in that account and why the
  // asset was bought, written on its page: the decision can still change.
  const thesis = el('div', { class: 'tx-sheet-thesis', hidden: true })
  const pastTrades = new Map<number, Transaction[]>()
  const message = el('p', { class: 'field-error', role: 'alert' })
  // A buy can name the decision it came from; the page's own is chosen, and
  // for a new buy the newest without one yet.
  const decision = el('select', { class: 'select' })
  const decisions = new Map<number, Decision[]>()
  let chosen: string | null = existing ? String(existing.decisionId ?? '') : options.preset?.decisionId ? String(options.preset.decisionId) : null
  decision.addEventListener('change', () => { chosen = decision.value })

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
    currency: field('Currency', currency),
    decision: field('From your decision', decision, undefined, true)
  }

  function drawSale(t: TransactionType): void {
    const selling = t === 'sell' && asset !== null
    const rows = selling ? pastTrades.get(asset!.id) : undefined
    if (selling && !rows) {
      const id = asset!.id
      listTransactions({ asset: id }).then((list) => {
        pastTrades.set(id, list)
        if (asset?.id === id) drawSale(type.value as TransactionType)
      }, () => pastTrades.set(id, []))
    }
    const since = rows && asset ? heldSince(rows, Number(account.value), asset.id, { date: date.value || today, id: existing?.id }) : null
    const lines = [
      since ? el('p', { text: `Held since ${shortDate(since)}, ${heldFor(since, date.value || today)}.` }) : '',
      selling && asset?.thesis ? el('p', { text: `Why you own it: ${asset.thesis}` }) : ''
    ].filter(Boolean)
    thesis.replaceChildren(...lines)
    thesis.hidden = !selling || !lines.length
  }

  function drawDecisions(t: TransactionType): void {
    const known = t === 'buy' && asset ? decisions.get(asset.id) : undefined
    if (t === 'buy' && asset && !known) {
      const id = asset.id
      decisions.set(id, [])
      listDecisions(id).then((list) => {
        decisions.set(id, list)
        drawDecisions(type.value as TransactionType)
      }, () => {})
    }
    const near = decisionsFor(known ?? [], date.value || today)
    const offered = (known ?? []).filter((entry) => near.includes(entry) || String(entry.id) === chosen)
    const wanted = chosen ?? String(near.find((entry) => !entry.buys.length)?.id ?? '')
    decision.replaceChildren(el('option', { value: '', text: 'None' }), ...offered.map((entry) =>
      el('option', { value: String(entry.id), text: `${shortDate(entry.date)}: ${entry.reason.length > 60 ? `${entry.reason.slice(0, 57)}...` : entry.reason}` })))
    decision.value = offered.some((entry) => String(entry.id) === wanted) ? wanted : ''
    fields.decision.hidden = !offered.length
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
    drawSale(t)
    drawDecisions(t)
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
  for (const input of [account, date]) input.addEventListener('change', () => {
    drawSale(type.value as TransactionType)
    drawDecisions(type.value as TransactionType)
  })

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
    fields.asset, thesis, field('Date', date), fields.quantity, fields.price, fields.fee, fields.ratio, fields.amount, fields.received, fields.withheld, fields.currency, fields.decision,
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
    // Left alone when its decisions could not be read.
    if (t === 'buy' && !fields.decision.hidden) body.decisionId = decision.value ? Number(decision.value) : null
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
