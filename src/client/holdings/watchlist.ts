// The watchlist: businesses you would like to own, with what each earns for
// its price, most first, and your own value when you set one. instruction.md
// 10.7.
import type { PageContext } from '../app/pages.js'
import { openAssetPicker } from '../assets/asset-picker.js'
import { errorText } from '../assets/asset-sheets.js'
import { reviewText } from '../assets/value-history.js'
import { assetMark } from '../shared/asset-mark.js'
import { el } from '../shared/dom.js'
import { money, percent, shortDate } from '../shared/money.js'
import { CHECK_LABELS, STAGE_NAMES, funnelText, getWatchlist, type CheckTest, type WatchRow } from '../shared/owner-api.js'
import { checkBox, checkFigure, resultWord } from '../shared/check-box.js'
import { iconButton, pageHeading } from '../shared/page-chrome.js'
import { segmented } from '../shared/sheet.js'
import { loadingRegion, pageEmpty, pageError, skeleton } from '../shared/page-states.js'
import { getProfile, updateAsset } from '../shared/wealth-api.js'

const times = (value: number | null): string => (value === null ? '' : `${value.toFixed(1)}x earnings`)

type Sort = 'checklist' | 'yield' | 'value'
let sort: Sort = 'checklist'

// By earnings yield, most first; a loss after every profit, then none (in
// the server's order).
export function byYield(rows: WatchRow[]): WatchRow[] {
  return rows.map((row, index) => ({ row, index }))
    .sort((a, b) => (b.row.earningsYield ?? -Infinity) - (a.row.earningsYield ?? -Infinity) || a.index - b.index)
    .map(({ row }) => row)
}

// How many of a stage's tests pass, out of those judged: one not judged (a
// bank or insurer, or over equity at or below zero) is in neither number.
export function stageCount(tests: CheckTest[]): { passed: number, judged: number } {
  const judged = tests.filter((test) => test.reason !== 'financial' && test.reason !== 'equity')
  return { passed: judged.filter((test) => test.passed === true).length, judged: judged.length }
}

// Each stage as on its asset's page: how many tests pass and the stage's
// result, an X as soon as one fails, a dash only when none fails and one is
// unknown. Hover a box for each test and its figure.
function checklistCell(row: WatchRow): HTMLElement {
  const list = row.checklist
  if (!list) return el('td', { class: 'watch-tests' })
  return el('td', { class: 'check-cell watch-tests', 'aria-label': `Tests: ${funnelText(list)}` },
    ...list.stages.map((stage) => {
      const { passed, judged } = stageCount(stage.tests)
      const title = [`${STAGE_NAMES[stage.key]}: ${passed} of ${judged} tests pass`,
        ...stage.tests.map((test) => `${resultWord(test.passed)}: ${CHECK_LABELS[test.key]}, ${checkFigure(test)}`)].join('\n')
      return el('span', { class: 'check-stage', title },
        el('span', { class: 'check-stage-name', text: STAGE_NAMES[stage.key] }),
        el('span', { class: 'check-stage-count num', text: `${passed}/${judged}` }),
        checkBox(stage.passed, title))
    }))
}

// By your value: the deepest discount first, then above it, then no value
// set (in the earnings yield order the server gave).
export function byMargin(rows: WatchRow[]): WatchRow[] {
  return rows.map((row, index) => ({ row, index }))
    .sort((a, b) => (b.row.marginOfSafety ?? -Infinity) - (a.row.marginOfSafety ?? -Infinity) || a.index - b.index)
    .map(({ row }) => row)
}

// The price, and under it how far it is from your value when you set one:
// below it in bold, above it quiet. No green or red: those mean gain and loss.
function priceCell(row: WatchRow): HTMLElement {
  const m = row.marginOfSafety
  return el('td', {},
    el('span', { class: 'num', text: money(row.price, row.asset.currency, { isPrice: true }) }),
    m === null ? '' : el('span', { class: `cell-sub num${m >= 0 ? ' margin-below' : ''}`, title: `Your value ${money(row.valueEstimate, row.asset.currency, { isPrice: true })}`, text: `${percent(Math.abs(m))} ${m >= 0 ? 'below' : 'above'}` }),
    row.valueReview ? el('span', { class: 'cell-sub', text: 'Check value', title: reviewText(row.valueReview) }) : '')
}

// What the business earns for its price; a loss is said in one word.
function earningsCell(row: WatchRow): HTMLElement {
  const y = row.earningsYield
  if (y === null) return el('td', { class: 'watch-yield num', text: percent(null) })
  if (y < 0) return el('td', { class: 'watch-yield num', text: 'Loss' })
  return el('td', { class: 'watch-yield num' }, percent(y), el('span', { class: 'cell-sub check-sub', text: times(row.priceEarnings) }))
}

function row(entry: WatchRow, navigate: (path: string) => void): HTMLElement {
  const href = `/assets/${entry.asset.id}`
  const tr = el('tr', {},
    el('td', {}, el('span', { class: 'asset-line' }, assetMark(entry.asset, 'small'), el('span', { class: 'asset-cell' },
      el('span', { class: 'watch-symbol' }, el('a', { href, text: entry.asset.symbol }), entry.held ? el('span', { class: 'kind-badge', text: 'Held' }) : ''),
      el('small', { text: entry.asset.name })))),
    priceCell(entry),
    checklistCell(entry),
    earningsCell(entry),
    el('td', { class: 'num col-wide', text: percent(entry.returnOnEquity) }),
    el('td', { class: 'num col-wide', text: entry.dividendYield === null ? '' : percent(entry.dividendYield) }),
    el('td', { class: 'num col-wide' }, entry.nextEarnings ? shortDate(entry.nextEarnings) : '',
      entry.nextEarnings && entry.nextEarningsEstimated ? el('span', { class: 'cell-sub', text: 'estimated', title: 'Estimated by Nasdaq\'s data vendor from the company\'s past dates; the company has not set it yet' }) : ''))
  tr.addEventListener('click', (event) => {
    if ((event.target as Element).closest('a')) return
    navigate(href)
  })
  return tr
}

export function renderWatchlist(main: HTMLElement, context: PageContext): void {
  const body = el('div', { class: 'holdings' }, loadingRegion('Loading the watchlist', 'watchlist', skeleton({ height: 360 })))
  const add = (): void => {
    getProfile().then((profile) => openAssetPicker({
      marketData: context.capabilities.marketData,
      baseCurrency: profile.baseCurrency,
      onPick: (asset) => { updateAsset(asset.id, { watched: true }).then(load, (error) => window.alert(errorText(error))) }
    }), (error) => window.alert(errorText(error)))
  }
  const addButton = iconButton('plus', 'Watch an asset', { primary: true })
  addButton.addEventListener('click', add)
  main.append(pageHeading(context, { title: 'Watchlist', actions: [addButton] }), body)

  function load(): void {
    getWatchlist().then((rows) => {
      if (!rows.length) {
        body.replaceChildren(pageEmpty({
          eyebrow: 'Watchlist',
          title: 'Businesses you would like to own',
          description: 'Buffett and Munger kept a list of wonderful businesses and waited for a fair price. Watch one here or with the star on its page, and this list shows what each earns for its price.',
          action: { label: 'Watch an asset', onClick: add }
        }))
        return
      }
      const valued = rows.some((entry) => entry.marginOfSafety !== null)
      if (sort === 'value' && !valued) sort = 'checklist'
      const sorts: Array<[Sort, string]> = [['checklist', 'Checklist'], ['yield', 'Earnings yield'], ...(valued ? [['value', 'Your value'] as [Sort, string]] : [])]
      const shown = sort === 'value' ? byMargin(rows) : sort === 'yield' ? byYield(rows) : rows
      body.replaceChildren(
        el('div', { class: 'row' }, segmented('Sort by', sorts, sort, (value) => { sort = value as Sort; load() }),
          el('a', { class: 'button button--small', href: '/compare', text: 'Compare' })),
        el('div', { class: 'panel holdings-panel' },
          el('table', { class: `data-table holdings-table watch-table${sort === 'yield' ? ' watch-table--yield' : ''}` },
            el('thead', {}, el('tr', {},
              el('th', { scope: 'col', text: 'Asset' }),
              el('th', { scope: 'col', text: 'Price' }),
              el('th', { scope: 'col', class: 'watch-tests', text: 'Tests passed', title: 'Your guide\'s two stages, the business then the price, and how many of each stage\'s tests pass: a green check when all do, an X when any fails, a dash when none fails but some are unknown. Hover a box for each test and its figure' }),
              el('th', { scope: 'col', class: 'watch-yield', text: 'Earnings yield', title: 'A year of earnings per share over the price: what the business earns for each dollar you would pay' }),
              el('th', { scope: 'col', class: 'col-wide', text: 'Return on equity' }),
              el('th', { scope: 'col', class: 'col-wide', text: 'Yield', title: 'Dividend yield: the last 12 months of dividends per unit over the price' }),
              el('th', { scope: 'col', class: 'col-wide', text: 'Next results' }))),
            el('tbody', {}, ...shown.map((entry) => row(entry, context.navigate))))),
        el('p', { class: 'field-hint', text: sort === 'value'
          ? 'Furthest below your value first, then above it, then those without one. Set or change your value on an asset\'s page.'
          : sort === 'yield'
            ? 'Most earned for the price first; anything without earnings figures (funds, coins, listings not covered) last. Set your own value on an asset\'s page to see, under the price, how far the price is below or above it.'
            : 'Furthest through the funnel first (both stages, then the business only, then neither), then most earned for the price. Two stages, from your Buffett guide, each with how many of its tests pass: a check when all do, an X when any fails, a dash when none fails but some are unknown. The business: return on equity and on invested capital of 15% or more every year shown, debt it can carry, profitable every year. The price: earnings and owner earnings yields above a 10-year Treasury, and the price below your value. Banks and insurers skip the debt and invested capital tests. No test can tell whether an advantage will last: that is for why you own it. Each asset\'s page lists its results.' }))
    }, (error) => body.replaceChildren(pageError(errorText(error), load)))
  }
  load()
}
