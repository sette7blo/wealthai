import assert from 'node:assert/strict'
import test from 'node:test'

import { matchPage, type PageRoute } from '../../src/client/app/pages.js'
import { primaryRouteFor } from '../../src/client/app/routes.js'

test('every path belongs to a destination; asset pages to Holdings', () => {
  assert.equal(primaryRouteFor('/').path, '/')
  assert.equal(primaryRouteFor('/holdings').path, '/holdings')
  assert.equal(primaryRouteFor('/assets/4').path, '/holdings')
  assert.equal(primaryRouteFor('/transactions/import').path, '/transactions')
  assert.equal(primaryRouteFor('/accounts/').path, '/accounts')
  assert.equal(primaryRouteFor('/nowhere').path, '/')
})

test('literal segments beat parameters', () => {
  const render = (): void => {}
  const routes: PageRoute[] = [{ pattern: '/transactions/:id', render }, { pattern: '/transactions/import', render }, { pattern: '/', render }]
  assert.equal(matchPage(routes, '/transactions/import')?.route.pattern, '/transactions/import')
  assert.deepEqual(matchPage(routes, '/transactions/7')?.params, { id: '7' })
  assert.equal(matchPage(routes, '/')?.route.pattern, '/')
})
