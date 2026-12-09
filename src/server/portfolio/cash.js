// An account's cash, for accounts that track it: what each transaction adds
// to or takes from the cash in its currency, and which transactions bring
// money in from outside. Pure; the summary and the history share it.
// instruction.md 9.7.

// Change to the cash in t.currency.
export function cashEffect(t) {
  const fee = t.fee ?? 0
  switch (t.type) {
    case 'deposit': return t.amount - fee
    case 'withdrawal': return -t.amount
    case 'buy': return -(t.quantity * t.price + fee)
    case 'sell': return t.quantity * t.price - fee
    case 'dividend':
    case 'interest': return t.amount - fee
    case 'fee': return -t.amount
    default: return -fee
  }
}

// Money that crosses the account's edge, in t.currency: a deposit as sent,
// a withdrawal as received. Trades, income and fees stay inside.
export function externalFlow(t) {
  if (t.type === 'deposit') return { inflow: t.amount, outflow: 0 }
  if (t.type === 'withdrawal') return { inflow: 0, outflow: t.amount - (t.fee ?? 0) }
  return { inflow: 0, outflow: 0 }
}

// Balances per account and currency: Map accountId -> Map currency -> amount.
export function cashBalances(transactions, tracked) {
  const balances = new Map()
  for (const t of transactions) {
    const accountId = Number(t.account_id)
    if (!tracked(accountId)) continue
    if (!balances.has(accountId)) balances.set(accountId, new Map())
    const byCurrency = balances.get(accountId)
    byCurrency.set(t.currency, (byCurrency.get(t.currency) ?? 0) + cashEffect(t))
  }
  return balances
}
