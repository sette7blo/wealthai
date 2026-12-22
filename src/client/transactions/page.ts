// Activity: every transaction, newest first, to add, correct or delete.
// instruction.md 10.4.
import type { PageContext } from '../app/pages.js'
import { accountSelector, scopedAccount } from '../shared/account-scope.js'
import { el } from '../shared/dom.js'
import { entryChecksNote } from '../shared/entry-checks.js'
import { ApiError } from '../shared/http.js'
import { iconButton, pageHeading } from '../shared/page-chrome.js'
import { loadingRegion, pageEmpty, pageError, skeleton } from '../shared/page-states.js'
import { segmented } from '../shared/sheet.js'
import { getProfile, listAccounts, listAssets, listTransactions, type Transaction } from '../shared/wealth-api.js'
import { transactionList } from './transaction-list.js'
import { openTransactionSheet } from './transaction-sheet.js'

const GROUPS: Array<[string, string, string[]]> = [
  ['all', 'All', []],
  ['trades', 'Trades', ['buy', 'sell', 'transfer_in', 'transfer_out', 'split', 'reward']],
  ['income', 'Income', ['dividend', 'interest']],
  ['cash', 'Cash and fees', ['deposit', 'withdrawal', 'fee']]
]

export function renderActivity(main: HTMLElement, context: PageContext): void {
  const body = el('div', { class: 'activity' }, loadingRegion('Loading activity', 'activity', skeleton({ height: 44 }), skeleton({ height: 320 })))
  const add = iconButton('plus', 'Add a transaction', { primary: true })
  main.append(pageHeading(context, { title: 'Activity', actions: [iconButton('upload', 'Import a CSV', { href: '/transactions/import' }), add] }), body)
  let group = context.query.get('show') ?? 'all'
  let account = scopedAccount(context)

  const load = (): void => {
    Promise.all([listTransactions({ account }), listAccounts(), listAssets(), getProfile()]).then(([transactions, accounts, assets, profile]) => {
      const lookup = { accounts: new Map(accounts.map((entry) => [entry.id, entry])), assets: new Map(assets.map((entry) => [entry.id, entry])) }
      const open = (transaction?: Transaction): void => {
        if (!accounts.length) {
          context.navigate('/accounts?add=1')
          return
        }
        openTransactionSheet({ accounts, assets: lookup.assets, baseCurrency: profile.baseCurrency, marketData: context.capabilities.marketData, transaction, onSaved: load })
      }
      add.onclick = () => open()
      // ?add=1 (from other pages) opens the sheet once.
      if (context.query.get('add') === '1') {
        context.query.delete('add')
        history.replaceState(null, '', '/transactions')
        open()
      }
      // ?edit=<id> (from the entries to check) opens that one once.
      const editing = transactions.find((t) => String(t.id) === context.query.get('edit'))
      if (editing) {
        context.query.delete('edit')
        history.replaceState(null, '', '/transactions')
        open(editing)
      }
      const types = GROUPS.find(([key]) => key === group)?.[2] ?? []
      const shown = transactions.filter((t) => !types.length || types.includes(t.type))
      const filters = el('div', { class: 'activity-filters' },
        accountSelector(accounts, account, (id) => {
          const params = new URLSearchParams()
          if (id) params.set('account', String(id))
          if (group !== 'all') params.set('show', group)
          context.navigate(params.size ? `/transactions?${params}` : '/transactions', { replace: true })
        }),
        segmented('Show', GROUPS.map(([key, label]): [string, string] => [key, label]), group, (value) => { group = value; load() }))
      if (!transactions.length && !account) {
        body.replaceChildren(pageEmpty({ eyebrow: 'Activity', title: 'No transactions yet', description: accounts.length ? 'Add a buy, a deposit or a dividend, or import the CSV export of your broker.' : 'Start with an account: a broker, an exchange or a wallet.',
          action: accounts.length ? { label: 'Add a transaction', onClick: () => open() } : { label: 'Add an account', href: '/accounts?add=1' },
          secondary: accounts.length ? { label: 'Import a CSV', href: '/transactions/import' } : undefined }))
        return
      }
      body.replaceChildren(filters, entryChecksNote(account),
        shown.length ? transactionList(shown, lookup, (t) => open(t), { showAccount: accounts.length > 1 }) : el('p', { class: 'muted', text: 'Nothing of this kind.' }))
    }, (error) => body.replaceChildren(pageError(error instanceof ApiError ? error.message : 'Activity could not be loaded.', load)))
  }
  load()
}
