// Settings row for prices and exchange rates: when they were last fetched,
// what failed, and a button to fetch now.
import { errorText } from '../assets/asset-sheets.js'
import { el, icon } from '../shared/dom.js'
import { ICONS } from '../shared/icons.js'
import { getMarketStatus, refreshMarketData, type MarketStatus } from '../shared/wealth-api.js'

function when(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

export function marketSummary(status: MarketStatus): string {
  if (!status.enabled) return 'Off: prices are set by hand'
  if (!status.lastRun) return 'Not fetched yet'
  const errors = status.lastRun.errors.length
  return `Updated ${when(status.lastRun.finishedAt)}${errors ? `, ${errors} problem${errors === 1 ? '' : 's'}` : ''}`
}

export function marketDataSection(onStatus: (status: MarketStatus) => void): HTMLElement {
  const facts = el('div', { class: 'stack' })
  const refresh = el('button', { type: 'button', class: 'button button--primary' }, icon(ICONS.refresh, 16), 'Refresh now')

  function draw(status: MarketStatus): void {
    onStatus(status)
    refresh.hidden = !status.enabled
    const run = status.lastRun
    facts.replaceChildren(
      el('dl', { class: 'settings-facts' },
        el('dt', { text: 'Last update' }), el('dd', { text: run ? when(run.finishedAt) : 'never' }),
        el('dt', { text: 'Assets updated' }), el('dd', { text: run ? `${run.updated} of ${run.assets}` : '—' }),
        el('dt', { text: 'Currencies with rates' }), el('dd', { text: String(status.currencies.length) })),
      run?.errors.length ? el('ul', { class: 'settings-errors' }, ...run.errors.map((error) => el('li', {}, el('strong', { text: error.symbol }), ` ${error.message}`))) : '')
  }

  refresh.addEventListener('click', async () => {
    refresh.disabled = true
    refresh.replaceChildren(icon(ICONS.refresh, 16), 'Fetching...')
    try {
      await refreshMarketData()
      draw(await getMarketStatus())
    } catch (error) {
      facts.prepend(el('p', { class: 'message message--error', text: errorText(error) }))
    } finally {
      refresh.disabled = false
      refresh.replaceChildren(icon(ICONS.refresh, 16), 'Refresh now')
    }
  })

  void getMarketStatus().then(draw, (error) => facts.replaceChildren(el('p', { class: 'message message--error', text: errorText(error) })))
  return el('div', { class: 'settings-fields' },
    el('p', { class: 'field-hint', text: 'Stock, ETF and fund prices come from Yahoo Finance, coins from CoinGecko, exchange rates from the European Central Bank. They are fetched at start and every four hours. Wealthai sends only the symbols you hold, never amounts.' }),
    facts, el('div', { class: 'row' }, refresh))
}
