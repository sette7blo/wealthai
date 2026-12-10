// Which account the pages show: one choice for the whole app, made from one
// selector under the title of the Overview, Holdings, Income, Results and
// Activity. Kept for the session and in the address (?account=), so moving
// between pages, a reload or a link keeps it. instruction.md 10.
import type { PageContext } from '../app/pages.js'
import { el, icon } from './dom.js'
import { ICONS } from './icons.js'
import { money, percent } from './money.js'
import { openSheet } from './sheet.js'
import { ACCOUNT_KINDS, getAccountFigures, type Account } from './wealth-api.js'

const KEY = 'wealthai.account'
const KIND_LABELS = new Map(ACCOUNT_KINDS)

const stored = (): number | null => Number(globalThis.sessionStorage?.getItem(KEY)) || null

function remember(id: number | null): void {
  if (id) globalThis.sessionStorage?.setItem(KEY, String(id))
  else globalThis.sessionStorage?.removeItem(KEY)
}

// The account a page opens on: the address's, else the session's, which is
// then written into the address so a reload or a shared link keeps it.
export function scopedAccount(context: PageContext): number | null {
  const asked = Number(context.query.get('account')) || null
  if (asked) {
    remember(asked)
    return asked
  }
  const kept = stored()
  if (kept) {
    context.query.set('account', String(kept))
    history.replaceState(history.state, '', `${location.pathname}?${context.query.toString()}`)
  }
  return kept
}

export const openAccounts = (accounts: Account[]): Account[] => accounts.filter((account) => !account.archived)

const allDetail = (accounts: Account[]): string => {
  const left = accounts.filter((account) => !account.inTotals).length
  return left ? `${accounts.length - left} of ${accounts.length} accounts counted` : `${accounts.length} accounts together`
}

function accountList(accounts: Account[], current: number | null, choose: (id: number | null) => void): HTMLElement {
  const rows = new Map<number | null, HTMLElement>()
  const row = (id: number | null, name: string, detail: string): HTMLElement => {
    const figures = el('span', { class: 'scope-figures' })
    const button = el('button', { type: 'button', class: 'scope-option', 'aria-pressed': String(id === current) },
      el('span', { class: 'scope-name' }, el('strong', { text: name }), el('small', { text: detail })),
      figures,
      id === current ? icon(ICONS.check, 18) : el('span', { class: 'scope-check' }))
    button.addEventListener('click', () => choose(id))
    rows.set(id, button)
    return el('li', {}, button)
  }
  const list = el('ul', { class: 'scope-list' },
    row(null, 'All accounts', allDetail(accounts)),
    ...accounts.map((account) => row(account.id, account.name, `${KIND_LABELS.get(account.kind) ?? 'Account'} · ${account.currency}`)))
  // Values arrive after the sheet opens: largest first, empty accounts last
  // and quieter.
  getAccountFigures().then(({ baseCurrency, accounts: figures }) => {
    const byId = new Map(figures.map((entry) => [entry.id, entry]))
    const total = figures.filter((entry) => entry.share !== null).reduce((sum, entry) => sum + entry.valueBase, 0)
    rows.get(null)?.querySelector('.scope-figures')?.append(el('span', { class: 'num', text: money(total, baseCurrency) }))
    const ordered = [...accounts].sort((a, b) => (byId.get(b.id)?.valueBase ?? 0) - (byId.get(a.id)?.valueBase ?? 0))
    for (const account of ordered) {
      const entry = byId.get(account.id)
      const button = rows.get(account.id)
      if (!entry || !button) continue
      button.querySelector('.scope-figures')?.append(el('span', { class: 'num', text: money(entry.valueBase, baseCurrency) }), entry.share === null ? el('small', { text: 'Not in totals' }) : el('small', { class: 'num', text: percent(entry.share) }))
      button.classList.toggle('scope-option--empty', entry.valueBase === 0)
      list.append(button.parentElement as HTMLElement)
    }
  }, () => {})
  return list
}

// The selector, or null with fewer than two open accounts. onChange gets the
// new account (null for all); the page moves to it.
export function accountSelector(accounts: Account[], current: number | null, onChange: (id: number | null) => void): HTMLElement | null {
  const open = openAccounts(accounts)
  if (open.length < 2) return null
  const chosen = open.find((account) => account.id === current) ?? null
  // An account archived or deleted since it was chosen: back to all of them.
  if (current && !chosen) {
    remember(null)
    queueMicrotask(() => onChange(null))
  }
  const button = el('button', { type: 'button', class: `scope-button${chosen ? ' scope-button--on' : ''}`, 'aria-haspopup': 'dialog', 'aria-label': `Showing ${chosen ? chosen.name : 'all accounts'}. Change the account` },
    icon(ICONS.accounts, 18), el('span', { class: 'scope-label', text: chosen ? chosen.name : 'All accounts' }), icon(ICONS.chevronDown, 16))
  button.addEventListener('click', () => {
    const sheet = openSheet({
      title: 'Accounts',
      content: accountList(open, chosen?.id ?? null, (id) => {
        sheet.close()
        if (id === (chosen?.id ?? null)) return
        remember(id)
        onChange(id)
      })
    })
  })
  return el('div', { class: 'scope' }, button)
}
