// Accounts inside Settings: each one with its details and value, to edit in
// the account sheet, and Add. The Accounts page keeps each one's figures.
// instruction.md 10.6.
import { openAccountSheet } from '../accounts/page.js'
import { errorText } from '../assets/asset-sheets.js'
import { el } from '../shared/dom.js'
import { amount } from '../shared/figures.js'
import { iconButton } from '../shared/page-chrome.js'
import { ACCOUNT_KINDS, getAccountFigures, updateAccount, type AccountFigures } from '../shared/wealth-api.js'

export const accountsSummary = (count: number): string => (count ? `${count} account${count === 1 ? '' : 's'}` : 'No accounts yet')

// The box counts the account in All accounts; the server keeps at least one
// ticked and says so. instruction.md 4.
function row(account: AccountFigures, onEdit: () => void, onCounted: (on: boolean) => void): HTMLElement {
  const kind = ACCOUNT_KINDS.find(([key]) => key === account.kind)?.[1] ?? account.kind
  const edit = iconButton('edit', `Edit ${account.name}`)
  edit.addEventListener('click', onEdit)
  const counted = el('input', { type: 'checkbox', checked: account.inTotals, 'aria-label': `Count ${account.name} in All accounts` }) as HTMLInputElement
  counted.addEventListener('change', () => onCounted(counted.checked))
  return el('li', { class: `settings-account${account.archived ? ' settings-account--archived' : ''}` },
    counted,
    el('span', { class: 'settings-account-copy' },
      el('strong', { text: account.name }),
      // Status first, so a narrow row cuts the cost method, not it.
      el('small', { text: [account.inTotals ? '' : 'Not in totals', account.archived ? 'Archived' : '', kind, account.currency, account.costMethod === 'fifo' ? 'FIFO' : 'average cost'].filter(Boolean).join(' · ') })),
    amount(account.value, account.currency),
    edit)
}

export function accountsSection(baseCurrency: string, onCount: (count: number) => void): HTMLElement {
  const holder = el('div', { class: 'settings-accounts' }, el('p', { class: 'muted', text: 'Loading...' }))
  // Outside the list, so a refusal stays after the list is drawn again.
  const message = el('p', { class: 'field-error', role: 'alert' })
  const load = (): void => {
    getAccountFigures().then((data) => {
      onCount(data.accounts.length)
      const add = el('button', { type: 'button', class: 'button button--small', text: 'Add an account' })
      add.addEventListener('click', () => openAccountSheet(baseCurrency, null, load))
      const counted = async (id: number, on: boolean): Promise<void> => {
        message.textContent = ''
        try {
          await updateAccount(id, { inTotals: on })
          load()
        } catch (error) {
          message.textContent = errorText(error)
          load()
        }
      }
      holder.replaceChildren(
        data.accounts.length > 1 ? el('p', { class: 'field-hint', text: 'Ticked accounts count in All accounts. One left out is still shown when you choose it alone.' }) : '',
        data.accounts.length ? el('ul', { class: 'settings-account-list' }, ...data.accounts.map((account) => row(account, () => openAccountSheet(baseCurrency, account, load), (on) => { void counted(account.id, on) }))) : el('p', { class: 'muted', text: 'An account holds what you bought through one broker, exchange or wallet.' }),
        message,
        el('div', { class: 'row' }, add, data.accounts.length ? el('a', { class: 'button button--small button--quiet', href: '/accounts', text: 'Figures by account' }) : ''))
    }, (error) => holder.replaceChildren(el('p', { class: 'field-error', text: errorText(error) })))
  }
  load()
  return holder
}
