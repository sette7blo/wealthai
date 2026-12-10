import assert from 'node:assert/strict'
import test from 'node:test'

import type { PageContext } from '../../src/client/app/pages.js'

// The session store and the address, as a browser tab has them.
const store = new Map<string, string>()
const g = globalThis as Record<string, unknown>
g.sessionStorage = { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value) }, removeItem: (key: string) => { store.delete(key) } }
let address = ''
g.location = { get pathname() { return address.split('?')[0] } }
g.history = { state: null, replaceState: (_state: unknown, _title: string, url: string) => { address = url } }

const { openAccounts, scopedAccount } = await import('../../src/client/shared/account-scope.js')

function visit(url: string): PageContext {
  address = url
  return { query: new URLSearchParams(url.split('?')[1] ?? '') } as unknown as PageContext
}

test('the account chosen is kept for the session and written into the address', () => {
  store.clear()
  assert.equal(scopedAccount(visit('/')), null)
  assert.equal(address, '/')
  // A link to one account (from the Accounts page) chooses it.
  assert.equal(scopedAccount(visit('/holdings?account=4')), 4)
  // Other pages open on it, and their address says so.
  const context = visit('/transactions?show=trades')
  assert.equal(scopedAccount(context), 4)
  assert.equal(address, '/transactions?show=trades&account=4')
  assert.equal(context.query.get('account'), '4')
  assert.equal(scopedAccount(visit('/income')), 4)
  // Nonsense in the address is all accounts, and does not drop the session's choice.
  assert.equal(scopedAccount(visit('/results?account=abc')), 4)
})

test('archived accounts are never offered', () => {
  const account = (id: number, archived: boolean) => ({ id, name: `A${id}`, archived }) as never
  assert.deepEqual(openAccounts([account(1, false), account(2, true), account(3, false)]).map((entry: { id: number }) => entry.id), [1, 3])
})
