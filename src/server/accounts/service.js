// Accounts: a broker, an exchange, a wallet. Each has its own currency and
// cost method; the portfolio adds them up. instruction.md 4.
import { createAccountRepository } from '../db/repositories/accounts.js'
import { currencyCode, oneOf, text } from '../shared/fields.js'
import { httpError } from '../shared/http.js'

export const ACCOUNT_KINDS = ['broker', 'exchange', 'wallet', 'bank', 'pension', 'other']
export const COST_METHODS = ['average', 'fifo']

export function toAccount(row) {
  return {
    id: Number(row.id),
    name: row.name,
    kind: row.kind,
    currency: row.currency,
    costMethod: row.cost_method,
    trackCash: Boolean(row.track_cash),
    notes: row.notes ?? null,
    archived: Boolean(row.archived),
    createdAt: row.created_at
  }
}

export function createAccountService(db, { countTransactions }) {
  const repository = createAccountRepository(db)

  function clean(input, current = null) {
    const name = text(input.name ?? current?.name, 'name', { max: 80, required: true })
    const other = repository.findByName(name)
    if (other && other.id !== current?.id) throw httpError(`An account named ${name} already exists`, 409)
    return {
      name,
      kind: oneOf(input.kind ?? current?.kind ?? 'broker', 'kind', ACCOUNT_KINDS),
      currency: currencyCode(input.currency ?? current?.currency),
      costMethod: oneOf(input.costMethod ?? current?.costMethod ?? 'average', 'costMethod', COST_METHODS),
      trackCash: input.trackCash === undefined ? current?.trackCash ?? false : Boolean(input.trackCash),
      notes: input.notes === undefined ? current?.notes ?? null : text(input.notes, 'notes', { max: 1000 }),
      archived: input.archived === undefined ? current?.archived ?? false : Boolean(input.archived)
    }
  }

  const listAccounts = () => repository.list().map(toAccount)

  function getAccount(id) {
    const row = repository.get(id)
    if (!row) throw httpError('Account not found', 404)
    return toAccount(row)
  }

  const createAccount = (input = {}) => toAccount(repository.insert(clean(input)))

  function updateAccount(id, input = {}) {
    const current = getAccount(id)
    return toAccount(repository.update(id, clean(input, current)))
  }

  // An account with history is archived instead, so the history stays right.
  function deleteAccount(id) {
    getAccount(id)
    if (countTransactions(id) > 0) throw httpError('This account has transactions. Archive it instead, or delete its transactions first.', 409)
    repository.remove(id)
  }

  return { listAccounts, getAccount, createAccount, updateAccount, deleteAccount }
}
