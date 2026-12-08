import assert from 'node:assert/strict'
import test from 'node:test'

import { replay } from '../src/server/transactions/ledger.js'

const buy = (date, quantity, price, fee = 0) => ({ type: 'buy', date, quantity, price, fee, amount: 0, currency: 'EUR' })
const sell = (date, quantity, price, fee = 0) => ({ type: 'sell', date, quantity, price, fee, amount: 0, currency: 'EUR' })
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} is not ${expected}`)

test('average cost puts buy fees in the cost and takes sell fees off the proceeds', () => {
  const position = replay([buy('2026-01-15', 10, 130, 2), buy('2026-06-15', 10, 150, 2), sell('2026-09-01', 5, 160, 2)])
  close(position.quantity, 15)
  close(position.cost, 2103)
  close(position.cost / position.quantity, 140.2)
  close(position.realized, 798 - 701)
  close(position.fees, 6)
  assert.equal(position.firstDate, '2026-01-15')
})

test('fifo sells the oldest units first', () => {
  const rows = [buy('2026-01-01', 10, 100), buy('2026-02-01', 10, 200), sell('2026-03-01', 15, 250)]
  const fifo = replay(rows, { method: 'fifo' })
  close(fifo.realized, 15 * 250 - (1000 + 5 * 200))
  close(fifo.cost, 1000)
  const average = replay(rows, { method: 'average' })
  close(average.realized, 15 * 250 - 15 * 150)
  close(average.cost, 750)
})

test('selling everything closes the position and clears the cost', () => {
  const position = replay([buy('2026-01-01', 3, 10), sell('2026-01-02', 3, 12)], { method: 'fifo' })
  assert.equal(position.quantity, 0)
  assert.equal(position.cost, 0)
  assert.deepEqual(position.lots, [])
  close(position.realized, 6)
})

test('a split multiplies the units and keeps the cost', () => {
  const position = replay([buy('2026-01-01', 10, 100), { type: 'split', date: '2026-02-01', quantity: 4, price: 0, fee: 0, amount: 0 }, sell('2026-03-01', 20, 30)], { method: 'fifo' })
  close(position.quantity, 20)
  close(position.cost, 500)
  close(position.realized, 600 - 500)
})

test('transfers move units at cost, without a gain', () => {
  const position = replay([
    { type: 'transfer_in', date: '2026-01-01', quantity: 2, price: 50, fee: 0, amount: 0 },
    { type: 'transfer_out', date: '2026-01-05', quantity: 1, price: 0, fee: 1, amount: 0 }
  ])
  close(position.quantity, 1)
  close(position.cost, 50)
  close(position.realized, -1)
})

test('dividends and rewards count as income; withheld tax is kept apart', () => {
  const position = replay([
    buy('2026-01-01', 1, 100),
    { type: 'dividend', date: '2026-02-01', quantity: 0, price: 0, amount: 10, fee: 1.5 },
    { type: 'reward', date: '2026-03-01', quantity: 0.5, price: 120, fee: 0, amount: 0 }
  ])
  close(position.dividends, 8.5)
  close(position.withheldBase, 1.5)
  close(position.income, 60)
  close(position.quantity, 1.5)
  close(position.cost, 160)
})

test('a fee on its own is a realized cost', () => {
  const position = replay([{ type: 'fee', date: '2026-01-01', quantity: 0, price: 0, amount: 4, fee: 0 }])
  close(position.realized, -4)
  close(position.fees, 4)
})

test('selling more than is held is reported, with what was held', () => {
  const position = replay([{ ...buy('2026-01-01', 1, 10), id: 1 }, { ...sell('2026-01-02', 2, 10), id: 2 }])
  assert.deepEqual(position.oversold, { id: 2, date: '2026-01-02', held: 1 })
})

test('base figures use the rate of each transaction day', () => {
  const rates = { '2026-01-01': 0.5, '2026-06-01': 0.8 }
  const position = replay([buy('2026-01-01', 10, 10), sell('2026-06-01', 10, 20)], { toBase: (value, currency, date) => value * rates[date] })
  close(position.realized, 100)
  close(position.realizedBase, 200 * 0.8 - 100 * 0.5)
})
