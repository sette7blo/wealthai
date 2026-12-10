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

// Where a transaction's cash lands: { unit, amount }. A trade, income or fee
// in a currency the account has had no deposit in by that day settles in the
// account's own currency at that day's rate, as a broker without that
// currency's side converts it. Deposits and withdrawals keep their currency;
// so does a transaction with no rate to convert at. instruction.md 9.7.
// accountCurrency(id) -> code; rate(from, to, date) -> factor or null.
export function settler(transactions, { accountCurrency, rate }) {
  const firstDeposit = new Map()
  for (const t of transactions) {
    if (t.type !== 'deposit') continue
    const key = `${t.account_id}:${t.currency}`
    if (!firstDeposit.has(key) || t.date < firstDeposit.get(key)) firstDeposit.set(key, t.date)
  }
  return (t) => {
    const amount = cashEffect(t)
    const own = accountCurrency(Number(t.account_id))
    if (!own || t.currency === own || t.type === 'deposit' || t.type === 'withdrawal') return { unit: t.currency, amount }
    const since = firstDeposit.get(`${t.account_id}:${t.currency}`)
    if (since && since <= t.date) return { unit: t.currency, amount }
    const factor = rate(t.currency, own, t.date)
    return factor === null ? { unit: t.currency, amount } : { unit: own, amount: amount * factor }
  }
}

// Balances per account and currency: Map accountId -> Map currency -> amount.
export function cashBalances(transactions, tracked, settle = (t) => ({ unit: t.currency, amount: cashEffect(t) })) {
  const balances = new Map()
  for (const t of transactions) {
    const accountId = Number(t.account_id)
    if (!tracked(accountId)) continue
    if (!balances.has(accountId)) balances.set(accountId, new Map())
    const byCurrency = balances.get(accountId)
    const { unit, amount } = settle(t)
    byCurrency.set(unit, (byCurrency.get(unit) ?? 0) + amount)
  }
  return balances
}
