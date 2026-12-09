// Accounts inside Settings: each one with its details and value, to edit in
// the account sheet, and Add. The Accounts page keeps each one's figures.
// instruction.md 10.6.
import { openAccountSheet } from '../accounts/page.js'
import { errorText } from '../assets/asset-sheets.js'
import { el } from '../shared/dom.js'
import { amount } from '../shared/figures.js'
import { iconButton } from '../shared/page-chrome.js'
import { ACCOUNT_KINDS, getAccountFigures, type AccountFigures } from '../shared/wealth-api.js'

export const accountsSummary = (count: number): string => (count ? `${count} account${count === 1 ? '' : 's'}` : 'No accounts yet')

function row(account: AccountFigures, onEdit: () => void): HTMLElement {
  const kind = ACCOUNT_KINDS.find(([key]) => key === account.kind)?.[1] ?? account.kind
  const edit = iconButton('edit', `Edit ${account.name}`)
  edit.addEventListener('click', onEdit)
  return el('li', { class: `settings-account${account.archived ? ' settings-account--archived' : ''}` },
    el('span', { class: 'settings-account-copy' },
      el('strong', { text: account.name }),
      el('small', { text: [kind, account.currency, account.costMethod === 'fifo' ? 'FIFO' : 'average cost', account.archived ? 'archived' : ''].filter(Boolean).join(' · ') })),
    amount(account.value, account.currency),
    edit)
}

export function accountsSection(baseCurrency: string, onCount: (count: number) => void): HTMLElement {
  const holder = el('div', { class: 'settings-accounts' }, el('p', { class: 'muted', text: 'Loading...' }))
  const load = (): void => {
    getAccountFigures().then((data) => {
      onCount(data.accounts.length)
      const add = el('button', { type: 'button', class: 'button button--small', text: 'Add an account' })
      add.addEventListener('click', () => openAccountSheet(baseCurrency, null, load))
      holder.replaceChildren(
        data.accounts.length ? el('ul', { class: 'settings-account-list' }, ...data.accounts.map((account) => row(account, () => openAccountSheet(baseCurrency, account, load)))) : el('p', { class: 'muted', text: 'An account holds what you bought through one broker, exchange or wallet.' }),
        el('div', { class: 'row' }, add, data.accounts.length ? el('a', { class: 'button button--small button--quiet', href: '/accounts', text: 'Figures by account' }) : ''))
    }, (error) => holder.replaceChildren(el('p', { class: 'field-error', text: errorText(error) })))
  }
  load()
  return holder
}
