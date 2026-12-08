// Replays one account's transactions in one asset, oldest first, into a
// position: units held, what they cost, and what has been made on them.
// Pure. instruction.md 7.
//
// - Buy fees are part of the cost; sell fees come off the proceeds.
// - average: every unit costs the same; a sale takes its share of the cost.
//   fifo: a sale takes the oldest units first.
// - A transfer in is a buy at the cost it carries; a transfer out removes
//   units at their cost without a gain. A reward (staking, airdrop) is
//   income at its value and units at that cost. A fee on its own is a
//   realized cost.
// - A split multiplies units by its ratio; the cost stays.
// - Every amount is also kept in the base currency through toBase(amount,
//   currency, date), at the rate of the transaction's day. An unknown rate
//   makes the base figures NaN, which the portfolio shows as unknown.

const EPSILON = 1e-9

export function emptyPosition() {
  return {
    quantity: 0, cost: 0, costBase: 0,
    realized: 0, realizedBase: 0,
    fees: 0, feesBase: 0,
    dividends: 0, dividendsBase: 0, withheldBase: 0,
    income: 0, incomeBase: 0,
    firstDate: null, oversold: null, lots: []
  }
}

function takeCost(position, quantity, method) {
  if (method === 'fifo') {
    let left = quantity
    let cost = 0
    let costBase = 0
    while (left > EPSILON && position.lots.length) {
      const lot = position.lots[0]
      const share = Math.min(1, left / lot.quantity)
      cost += lot.cost * share
      costBase += lot.costBase * share
      left -= lot.quantity * share
      if (share >= 1 - EPSILON) position.lots.shift()
      else {
        lot.quantity *= 1 - share
        lot.cost *= 1 - share
        lot.costBase *= 1 - share
      }
    }
    return { cost, costBase }
  }
  const share = position.quantity > EPSILON ? Math.min(1, quantity / position.quantity) : 1
  return { cost: position.cost * share, costBase: position.costBase * share }
}

function addUnits(position, quantity, cost, costBase) {
  position.quantity += quantity
  position.cost += cost
  position.costBase += costBase
  position.lots.push({ quantity, cost, costBase })
}

function removeUnits(position, transaction, method) {
  if (transaction.quantity > position.quantity + EPSILON && !position.oversold) {
    position.oversold = { id: transaction.id ?? null, date: transaction.date, held: position.quantity }
  }
  const quantity = Math.min(transaction.quantity, position.quantity)
  const taken = takeCost(position, quantity, method)
  position.quantity -= quantity
  position.cost -= taken.cost
  position.costBase -= taken.costBase
  if (position.quantity < EPSILON) {
    position.quantity = 0
    position.cost = 0
    position.costBase = 0
    position.lots = []
  }
  return taken
}

export function applyTransaction(position, t, method, toBase) {
  const base = (value, currency = t.currency) => toBase(value, currency, t.date)
  const fee = t.fee ?? 0
  position.fees += fee
  position.feesBase += fee ? base(fee) : 0
  switch (t.type) {
    case 'buy':
    case 'transfer_in':
    case 'reward': {
      position.firstDate ??= t.date
      const value = t.quantity * t.price
      addUnits(position, t.quantity, value + fee, base(value + fee))
      if (t.type === 'reward') {
        position.income += value
        position.incomeBase += base(value)
      }
      break
    }
    case 'sell': {
      const proceeds = t.quantity * t.price - fee
      const taken = removeUnits(position, t, method)
      position.realized += proceeds - taken.cost
      position.realizedBase += base(proceeds) - taken.costBase
      break
    }
    case 'transfer_out': {
      removeUnits(position, t, method)
      position.realized -= fee
      position.realizedBase -= fee ? base(fee) : 0
      break
    }
    case 'split': {
      if (t.quantity > 0) {
        position.quantity *= t.quantity
        for (const lot of position.lots) lot.quantity *= t.quantity
      }
      break
    }
    case 'dividend': {
      position.dividends += t.amount - fee
      position.dividendsBase += base(t.amount - fee)
      position.withheldBase += fee ? base(fee) : 0
      break
    }
    case 'fee': {
      // A fee on its own (custody, account) is a cost already paid.
      position.fees += t.amount
      position.feesBase += base(t.amount)
      position.realized -= t.amount
      position.realizedBase -= base(t.amount)
      break
    }
    case 'interest': {
      position.income += t.amount - fee
      position.incomeBase += base(t.amount - fee)
      break
    }
    default:
      break
  }
  return position
}

// Transactions must be in date order (same day: entry order).
export function replay(transactions, { method = 'average', toBase = (value) => value } = {}) {
  const position = emptyPosition()
  for (const transaction of transactions) applyTransaction(position, transaction, method, toBase)
  return position
}
