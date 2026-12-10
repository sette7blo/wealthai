// Accounts: each broker, exchange or wallet with its own figures, and the
// sheet to add or change one. instruction.md 10.5.
import type { PageContext } from '../app/pages.js'
import { errorText, field, select } from '../assets/asset-sheets.js'
import { currencySelect } from '../shared/currency-select.js'
import { el, icon } from '../shared/dom.js'
import { amount } from '../shared/figures.js'
import { ICONS } from '../shared/icons.js'
import { percent } from '../shared/money.js'
import { iconButton, pageHeading } from '../shared/page-chrome.js'
import { loadingRegion, pageEmpty, pageError, skeleton } from '../shared/page-states.js'
import { openSheet } from '../shared/sheet.js'
import { ACCOUNT_KINDS, createAccount, deleteAccount, getAccountFigures, getProfile, updateAccount, type Account, type AccountFigures } from '../shared/wealth-api.js'

export function openAccountSheet(baseCurrency: string, existing: Account | null, onSaved: () => void): void {
  const name = el('input', { class: 'input', required: true, maxlength: 80, value: existing?.name ?? '', placeholder: 'Degiro, Kraken, Ledger...' })
  const kind = select(ACCOUNT_KINDS, existing?.kind ?? 'broker')
  const currency = currencySelect(existing?.currency ?? baseCurrency)
  const method = select([['average', 'Average cost'], ['fifo', 'First in, first out']], existing?.costMethod ?? 'average')
  const notes = el('input', { class: 'input', maxlength: 1000, value: existing?.notes ?? '' })
  const archived = el('input', { type: 'checkbox', checked: existing?.archived ?? false })
  const inTotals = el('input', { type: 'checkbox', checked: existing?.inTotals ?? true })
  const trackCash = el('input', { type: 'checkbox', checked: existing?.trackCash ?? false })
  const message = el('p', { class: 'field-error', role: 'alert' })
  const form = el('form', { class: 'form-grid', id: 'account-form' },
    field('Name', name, undefined, true), field('Kind', kind), field('Currency', currency, 'Cash moves default to it.'),
    field('Cost method', method, 'How a sale picks the cost of the units sold. Average suits most brokers in Europe; FIFO is required for tax in some countries.', true),
    el('div', { class: 'field field--wide' },
      el('label', { class: 'check' }, trackCash, el('span', { text: 'Track cash' })),
      el('span', { class: 'field-hint', text: 'Deposits add cash; buys and fees take from it; sales, dividends and interest add to it. Cash counts in the value and returns. Record a deposit for the cash you start with.' })),
    field('Notes', notes, undefined, true),
    el('div', { class: 'field field--wide' },
      el('label', { class: 'check' }, inTotals, el('span', { text: 'Count in All accounts' })),
      el('span', { class: 'field-hint', text: 'Off: left out of every total and return for all accounts; still shown when you choose it alone.' })),
    existing ? el('label', { class: 'check field--wide' }, archived, el('span', { text: 'Archived: hidden from filters, history kept' })) : null,
    el('div', { class: 'field--wide' }, message))
  const save = el('button', { type: 'submit', class: 'button button--accent', form: 'account-form', text: existing ? 'Save' : 'Add account' })
  const footer: HTMLElement[] = [save]
  if (existing) {
    const remove = el('button', { type: 'button', class: 'button button--danger' }, icon(ICONS.trash, 16), 'Delete')
    remove.addEventListener('click', async () => {
      if (!window.confirm(`Delete ${existing.name}?`)) return
      try {
        await deleteAccount(existing.id)
        dialog.close()
        onSaved()
      } catch (error) {
        message.textContent = errorText(error)
      }
    })
    footer.unshift(remove)
  }
  const dialog = openSheet({ title: existing ? `Edit ${existing.name}` : 'Add an account', content: form, footer })
  if (!existing) name.focus()
  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    save.disabled = true
    const input = { name: name.value, kind: kind.value as Account['kind'], currency: currency.value, costMethod: method.value as Account['costMethod'], trackCash: trackCash.checked, notes: notes.value || null, inTotals: inTotals.checked }
    try {
      if (existing) await updateAccount(existing.id, { ...input, archived: archived.checked })
      else await createAccount(input)
      dialog.close()
      onSaved()
    } catch (error) {
      message.textContent = errorText(error)
      save.disabled = false
    }
  })
}

function card(account: AccountFigures, base: string, onEdit: () => void): HTMLElement {
  const kind = ACCOUNT_KINDS.find(([key]) => key === account.kind)?.[1] ?? account.kind
  const edit = iconButton('edit', `Edit ${account.name}`)
  edit.addEventListener('click', onEdit)
  return el('article', { class: `panel account-card${account.archived ? ' account-card--archived' : ''}` },
    el('div', { class: 'panel-head' },
      el('div', { class: 'account-title' }, el('h2', { text: account.name }),
        el('small', { class: 'muted', text: [kind, account.currency, account.costMethod === 'fifo' ? 'FIFO' : 'average cost', account.archived ? 'archived' : '', account.inTotals ? '' : 'not in totals'].filter(Boolean).join(' · ') })),
      edit),
    el('div', { class: 'account-value' },
      el('span', { class: 'stat-label', text: 'Value' }),
      el('strong', { class: 'account-value-main' }, amount(account.value, account.currency)),
      account.currency !== base ? el('small', { class: 'muted account-base' }, amount(account.valueBase, base), ` in ${base}`) : null),
    el('div', { class: `account-figures${account.trackCash ? ' account-figures--cash' : ''}` },
      account.trackCash ? el('div', {}, el('span', { class: 'stat-label', text: 'Cash' }), el('strong', { class: 'stat-value' }, amount(account.cash, account.currency, { toned: account.cash < 0 }))) : null,
      el('div', {}, el('span', { class: 'stat-label', text: 'Unrealized' }), el('strong', { class: 'stat-value' }, amount(account.unrealized, account.currency, { signed: true, toned: true }))),
      el('div', {}, el('span', { class: 'stat-label', text: 'Share' }), el('strong', { class: 'stat-value num', text: account.share === null ? 'Not counted' : percent(account.share) }))),
    el('div', { class: 'row' },
      el('a', { class: 'button button--small', href: `/holdings?account=${account.id}`, text: `${account.holdings} holding${account.holdings === 1 ? '' : 's'}` }),
      el('a', { class: 'button button--small button--quiet', href: `/transactions?account=${account.id}`, text: 'Activity' })),
    account.notes ? el('p', { class: 'field-hint', text: account.notes }) : null)
}

export function renderAccounts(main: HTMLElement, context: PageContext): void {
  const body = el('div', { class: 'accounts' }, loadingRegion('Loading accounts', 'accounts', skeleton({ height: 160 }), skeleton({ height: 160 })))
  const add = iconButton('plus', 'Add an account', { primary: true })
  main.append(pageHeading(context, { title: 'Accounts', actions: [add] }), body)

  const load = (): void => {
    Promise.all([getAccountFigures(), getProfile()]).then(([data, profile]) => {
      const sheet = (account: Account | null): void => openAccountSheet(profile.baseCurrency, account, load)
      add.onclick = () => sheet(null)
      if (context.query.get('add') === '1') {
        context.query.delete('add')
        history.replaceState(null, '', '/accounts')
        sheet(null)
      }
      body.replaceChildren(data.accounts.length
        ? el('div', { class: 'account-grid' }, ...data.accounts.map((account) => card(account, data.baseCurrency, () => sheet(account))))
        : pageEmpty({ eyebrow: 'Accounts', title: 'No accounts yet', description: 'An account holds what you bought through one broker, exchange or wallet. The overview adds them all together.', action: { label: 'Add an account', onClick: () => sheet(null) } }))
    }, (error) => body.replaceChildren(pageError(errorText(error), load)))
  }
  load()
}
