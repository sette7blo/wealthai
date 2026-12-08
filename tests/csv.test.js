import assert from 'node:assert/strict'
import test from 'node:test'

import { parseDate, parseNumber, readCsv, typeFor } from '../src/server/transactions/csv.js'

test('headers map to fields by common names; others are listed as ignored', () => {
  const result = readCsv('﻿Trade Date,Action,Ticker,Shares,Price,Commission,Broker ID\n2026-01-02,Buy,AAPL,3,"1,200.50",1,x\n')
  assert.deepEqual(result.columns, ['date', 'type', 'symbol', 'quantity', 'price', 'fee', null])
  assert.deepEqual(result.unknown, ['Broker ID'])
  assert.deepEqual(result.records, [{ line: 2, fields: { date: '2026-01-02', type: 'Buy', symbol: 'AAPL', quantity: '3', price: '1,200.50', fee: '1' } }])
})

test('semicolon files use decimal commas; quoted fields keep separators and quotes', () => {
  const result = readCsv('date;type;symbol;quantity;price;note\r\n15.03.2026;sell;VWCE;1,5;1.234,50;"say ""hi""; ok"\r\n\r\n')
  assert.equal(result.separator, ';')
  assert.equal(result.records.length, 1)
  assert.equal(result.records[0].fields.note, 'say "hi"; ok')
  assert.equal(parseNumber(result.records[0].fields.price, ';'), 1234.5)
  assert.equal(parseNumber(result.records[0].fields.quantity, ';'), 1.5)
})

test('numbers drop currency signs and signs; nonsense is NaN, blank is null', () => {
  assert.equal(parseNumber('-$1,000.25', ','), 1000.25)
  assert.equal(parseNumber('12 EUR', ','), 12)
  assert.equal(parseNumber('', ','), null)
  assert.ok(Number.isNaN(parseNumber('abc', ',')))
})

test('dates are ISO or day first', () => {
  assert.equal(parseDate('2026-03-15T10:00:00Z'), '2026-03-15')
  assert.equal(parseDate('5/3/2026'), '2026-03-05')
  assert.equal(parseDate('15.03.2026'), '2026-03-15')
  assert.equal(parseDate('March 5'), null)
})

test('types are read from broker wording', () => {
  assert.equal(typeFor('Market Buy'), 'buy')
  assert.equal(typeFor('STAKING'), 'reward')
  assert.equal(typeFor('Transfer In'), 'transfer_in')
  assert.equal(typeFor('mystery'), null)
})
