// Entries that make the returns wrong: a trade recorded far from the market
// price of its day (often a wrong date), and cash that was below zero for a
// while (often a deposit dated after what it paid for). Pure; nothing is
// changed, the owner is told. instruction.md 9.15.
import { settler } from './cash.js'
import { addDays } from './history.js'

// A trade is compared with every close this many days around it: thinly
// traded listings move a lot from one day to the next.
const AROUND_DAYS = 7
const TOO_LOW = 0.8
const TOO_HIGH = 1.25
// Cash below zero for less than this is a payment settling.
const SETTLING_DAYS = 7
// Cash this far below zero, as a part of what was deposited, is rounding and
// conversion fees Wealthai does not know.
const DRIFT = 0.01

// Buys and sales outside the closes around them; closes: Map assetId ->
// [[date, close]]. Yahoo closes are split-adjusted, so they are scaled by the
// account's splits still to come, as in history.js.
export function unusualTrades(transactions, assets, closes) {
  return transactions.filter((t) => (t.type === 'buy' || t.type === 'sell') && !t.price_confirmed).flatMap((t) => {
    const asset = assets.get(Number(t.asset_id))
    const [first, last] = [addDays(t.date, -AROUND_DAYS), addDays(t.date, AROUND_DAYS)]
    const near = (closes.get(Number(t.asset_id)) ?? []).filter(([date]) => date >= first && date <= last).map(([, close]) => close)
    if (!asset || !near.length) return []
    const splits = asset.provider !== 'yahoo' ? 1 : transactions
      .filter((other) => other.type === 'split' && other.quantity > 0 && other.asset_id === t.asset_id && other.account_id === t.account_id && other.date > t.date)
      .reduce((factor, other) => factor * other.quantity, 1)
    const low = Math.min(...near) * splits
    const high = Math.max(...near) * splits
    if (t.price >= low * TOO_LOW && t.price <= high * TOO_HIGH) return []
    return [{ transactionId: Number(t.id), assetId: asset.id, symbol: asset.symbol, type: t.type, date: t.date, quantity: t.quantity, price: t.price, currency: t.currency, low, high }]
  })
}

// Times an account's tracked cash was below zero that are now over; today's
// is the summary's warning.
export function cashGaps(transactions, accounts, fx) {
  const settle = settler(transactions, { accountCurrency: (id) => accounts.get(id)?.currency, rate: (from, to, date) => fx.rate(from, to, date) })
  const balances = new Map()
  const deposited = new Map()
  for (const t of transactions) {
    const account = accounts.get(Number(t.account_id))
    if (!account?.track_cash) continue
    const { unit, amount } = settle(t)
    const key = `${t.account_id}:${unit}`
    if (t.type === 'deposit') deposited.set(key, (deposited.get(key) ?? 0) + t.amount)
    if (!balances.has(key)) balances.set(key, { account, unit, days: [] })
    const { days } = balances.get(key)
    const balance = (days.at(-1)?.balance ?? 0) + amount
    if (days.at(-1)?.date === t.date) days.at(-1).balance = balance
    else days.push({ date: t.date, balance })
  }
  const gaps = []
  for (const [key, { account, unit, days }] of balances) {
    const floor = -1 - DRIFT * (deposited.get(key) ?? 0)
    let from = null
    for (const { date, balance } of days) {
      if (balance < floor) from ??= date
      else if (from !== null) {
        if (date > addDays(from, SETTLING_DAYS)) gaps.push({ accountId: Number(account.id), account: account.name, currency: unit, from, to: date })
        from = null
      }
    }
  }
  return gaps
}

// The same in words, for Omaha: per-share prices and dates, no amounts.
export function entryWarnings({ trades, cash }, from) {
  const round = (value) => Math.round(value * 100) / 100
  return [
    ...trades.filter((trade) => trade.date >= from).map((trade) => `The ${trade.type} of ${trade.symbol} on ${trade.date} is recorded at ${trade.price} ${trade.currency}, but it closed between ${round(trade.low)} and ${round(trade.high)} around then: its date or price may be wrong, and returns over that day with it`),
    ...cash.filter((gap) => gap.to >= from).map((gap) => `Cash in ${gap.account} (${gap.currency}) was below zero from ${gap.from} to ${gap.to}: a deposit is probably dated too late, and returns over that time are not reliable`)
  ]
}
