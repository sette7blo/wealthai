// Compare: two to four companies you hold or watch, side by side over the
// same years. Facts and your own tests; no score and no winner.
// instruction.md 10.12.
import type { PageContext } from '../app/pages.js'
import { errorText } from '../assets/asset-sheets.js'
import { openAdviser } from '../shared/adviser-api.js'
import { assetMark } from '../shared/asset-mark.js'
import { checkBox, checkFigure, resultWord } from '../shared/check-box.js'
import { bestOf, chosenAssets, COMPARE_MAX, getComparison, yearsText, type Comparison } from '../shared/compare-api.js'
import { el, icon } from '../shared/dom.js'
import { ICONS } from '../shared/icons.js'
import { CHECK_LABELS, SHORT_CHECKS, STAGE_NAMES, type CheckKey } from '../shared/owner-api.js'
import { pageHeading } from '../shared/page-chrome.js'
import { loadingRegion, pageError, skeleton } from '../shared/page-states.js'
import { getHoldings, getProfile, listAssets, type Asset } from '../shared/wealth-api.js'
import { groups } from './compare-rows.js'
import { openCompareShare } from './compare-share.js'

const wide = (count: number, text: string): HTMLElement => el('tr', { class: 'compare-group' }, el('th', { colspan: count + 1, scope: 'colgroup', text }))

function table({ years, companies }: Comparison, assets: Asset[], remove: (id: number) => void): HTMLElement {
  const count = companies.length
  const figures = groups(years.length).flatMap(([name, rows]) => [wide(count, name), ...rows.map((row) => {
    const best = row.better ? bestOf(companies.map(row.value), row.better) : []
    return el('tr', {}, el('th', { scope: 'row', text: row.label, title: row.hint }), ...companies.map((company, i) => {
      const sub = row.sub?.(company)
      return el('td', { class: `num${best[i] ? ' compare-best' : ''}` }, row.text(company), sub ? el('span', { class: 'cell-sub', text: sub }) : '')
    }))
  })])
  // Each company's checklist as on its own page, over all its own years.
  const stages = companies.find((company) => company.checklist)?.checklist?.stages ?? []
  const tests = stages.flatMap((stage) => stage.tests.map((test) => test.key as CheckKey).map((key) => el('tr', {},
    el('th', { scope: 'row', text: SHORT_CHECKS[key], title: `${STAGE_NAMES[stage.key]}: ${CHECK_LABELS[key]}` }),
    ...companies.map((company) => {
      const found = company.checklist?.stages.flatMap((entry) => entry.tests).find((entry) => entry.key === key)
      return el('td', {}, found ? checkBox(found.passed, `${resultWord(found.passed)}: ${checkFigure(found)}`) : '—')
    }))))
  return el('table', { class: 'data-table compare-table', style: `--companies: ${count}` },
    el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, el('span', { class: 'visually-hidden', text: 'Figure' })), ...companies.map((company) => {
      const close = el('button', { type: 'button', class: 'compare-remove', 'aria-label': `Take ${company.symbol} out`, title: 'Take out' }, icon(ICONS.close, 14))
      close.addEventListener('click', () => remove(company.assetId))
      return el('th', { scope: 'col' }, el('span', { class: 'compare-company' }, assetMark({ symbol: company.symbol, logo: assets.find((asset) => asset.id === company.assetId)?.logo ?? null }), el('span', { class: 'compare-symbol' }, el('a', { href: `/assets/${company.assetId}`, text: company.symbol }), close)))
    }))),
    el('tbody', {}, ...figures, ...(tests.length ? [wide(count, 'Your tests, over all the years each one has'), ...tests] : [])))
}

export function renderCompare(main: HTMLElement, context: PageContext): void {
  const body = el('div', { class: 'holdings compare' }, loadingRegion('Loading your companies', 'compare', skeleton({ height: 300 })))
  main.append(pageHeading(context, { title: 'Compare', back: { href: '/watchlist', label: 'Watchlist' } }), body)
  const chosen = chosenAssets(context.query.get('assets'))
  const go = (ids: number[]): void => context.navigate(ids.length ? `/compare?assets=${ids.join(',')}` : '/compare', { replace: true })

  // One more of the stocks held or watched.
  function chooser(companies: Asset[]): HTMLElement | '' {
    const left = companies.filter((asset) => !chosen.includes(asset.id))
    if (chosen.length >= COMPARE_MAX || !left.length) return ''
    const label = chosen.length ? 'Add another' : 'Choose a company'
    const select = el('select', { class: 'select compare-add', 'aria-label': label }, el('option', { value: '', text: label }), ...left.map((asset) => el('option', { value: asset.id, text: `${asset.symbol}, ${asset.name}` })))
    select.addEventListener('change', () => { if (select.value) go([...chosen, Number(select.value)]) })
    return select
  }

  const load = (): void => {
    Promise.all([listAssets(), getHoldings(), getProfile(), chosen.length > 1 ? getComparison(chosen) : null]).then(([assets, { holdings }, profile, comparison]) => {
      const held = new Set(holdings.map((holding) => holding.asset.id))
      const companies = assets.filter((asset) => asset.kind === 'stock' && (asset.watched || held.has(asset.id))).sort((a, b) => a.symbol.localeCompare(b.symbol))
      const add = chooser(companies)
      if (!comparison) {
        const first = assets.find((asset) => asset.id === chosen[0])
        body.replaceChildren(el('section', { class: 'panel compare-start' },
          first ? el('p', { class: 'asset-line' }, assetMark(first, 'small'), el('strong', { text: first.symbol }), ` ${first.name}`) : '',
          el('p', { text: !companies.length ? 'Hold or watch two companies to compare them.' : first ? 'Choose one to put beside it.' : 'Put two to four companies you hold or watch side by side, over the years all of them have.' }), add))
        return
      }
      const missing = comparison.companies.filter((company) => !company.hasFigures).map((company) => company.symbol)
      const ask = el('button', { type: 'button', class: 'button button--small', text: 'Ask Omaha' })
      const names = comparison.companies.map((company) => company.symbol)
      ask.addEventListener('click', () => openAdviser({ focus: { kind: 'portfolio', id: null }, question: `Compare ${names.slice(0, -1).join(', ')} and ${names.at(-1)} as businesses first, then their prices. Which would you rather own for ten years, and what would change your mind?` }))
      const share = el('button', { type: 'button', class: 'button button--small' }, icon(ICONS.share, 16), 'Share')
      share.addEventListener('click', () => openCompareShare(comparison, assets))
      body.replaceChildren(
        el('div', { class: 'row' }, add, context.capabilities.adviser && profile.adviser ? ask : '', missing.length < names.length ? share : ''),
        el('p', { class: 'field-hint', text: `${yearsText(comparison.years)} Bold is the best in its row.${missing.length ? ` No company figures for ${missing.join(' and ')}.` : ''}` }),
        el('div', { class: 'panel holdings-panel' }, table(comparison, assets, (id) => go(chosen.filter((entry) => entry !== id)))),
        el('p', { class: 'field-hint', text: 'Years are matched by the calendar year they mostly cover: a fiscal year that ended in March 2026 is beside one that ended in December 2025. Growth runs from the first year to the last, so a poor first year flatters it. Banks and insurers have no margins, debt or revenue growth here: theirs do not compare. Different industries earn and borrow differently, so margins and debt say most between rivals. No figure here says whether an advantage will last.' }))
    }, (error) => body.replaceChildren(pageError(errorText(error), load)))
  }
  load()
}
