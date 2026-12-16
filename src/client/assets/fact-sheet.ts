// An ETF or fund's split by sector and country and its largest holdings, on
// its page. The owner reads them from the issuer's fact sheet with the
// Adviser (a link or a file) or types them; nothing is saved until Save. The
// allocation spreads the fund's value over the split. instruction.md 9.13.
import { el } from '../shared/dom.js'
import { iconButton } from '../shared/page-chrome.js'
import { percent, shortDate } from '../shared/money.js'
import { foldSlices } from '../shared/charts.js'
import {
  deleteBreakdown, getBreakdown, readFactSheetFile, readFactSheetLink, saveBreakdown,
  type Breakdown, type BreakdownInput, type MarketSplit, type Proposal, type Weight
} from '../shared/breakdown-api.js'
import { updateAsset, type Asset } from '../shared/wealth-api.js'
import { errorText } from './asset-sheets.js'
import { holdingsEditor, holdingsList } from './fund-holdings.js'
import { MAX_UPLOAD_BYTES, SECTOR_NAMES, cleanRows, isStale, sourceLabel, totalWarning } from './split.js'

const today = (): string => new Date().toISOString().slice(0, 10)

// A share bar and table, like the Overview's, of weights instead of values.
function weightsChart(rows: Weight[], label: string): HTMLElement {
  const covered = rows.reduce((sum, row) => sum + row.weight, 0)
  const scale = covered > 100 ? 100 / covered : 1
  const slices = [...rows.map((row) => ({ ...row, weight: row.weight * scale })), ...(covered < 99.5 ? [{ name: 'Not set', weight: 100 - covered }] : [])]
    .map((row) => ({ key: row.name, label: row.name, valueBase: row.weight, share: row.weight / 100 }))
  const parts = foldSlices(slices)
  const bar = el('div', { class: 'alloc-bar', role: 'img', 'aria-label': `${label}: ${parts.map((part) => `${part.label} ${percent(part.share)}`).join(', ')}` })
  for (const part of parts) {
    const segment = el('span', { class: 'alloc-segment', title: `${part.label}: ${percent(part.share)}` })
    segment.style.flexGrow = String(Math.max(part.share, 0.002))
    segment.style.background = part.color
    bar.append(segment)
  }
  return el('div', { class: 'alloc split-chart' },
    el('h3', { class: 'split-title', text: label }), bar,
    el('table', { class: 'alloc-table' }, el('caption', { class: 'visually-hidden', text: label }),
      el('tbody', {}, ...parts.map((part) => el('tr', {},
        el('th', { scope: 'row' }, el('span', { class: 'alloc-name' }, el('span', { class: 'alloc-swatch', style: `background:${part.color}` }), part.label)),
        el('td', { class: 'num', text: percent(part.share) }))))))
}

// Editable rows: a name (a sector from the list, or a country typed) and a
// weight, with the total checked as the owner types.
function rowsEditor(title: string, rows: Weight[], kind: 'sector' | 'country'): { element: HTMLElement, read: () => Weight[] } {
  const body = el('tbody')
  const warning = el('p', { class: 'field-hint', role: 'status' })
  const read = (): Weight[] => [...body.querySelectorAll('tr')].map((tr) => ({
    name: (tr.querySelector('.split-name') as HTMLInputElement | HTMLSelectElement).value,
    weight: Number((tr.querySelector('.split-weight') as HTMLInputElement).value)
  }))
  const check = (): void => {
    const text = totalWarning(read())
    warning.textContent = text ?? ''
    warning.classList.toggle('tone-loss', Boolean(text))
  }
  const addRow = (row: Weight): void => {
    const name = kind === 'sector'
      ? el('select', { class: 'select split-name', 'aria-label': 'Sector' }, ...SECTOR_NAMES.map((sector) => el('option', { value: sector, text: sector })))
      : el('input', { class: 'input split-name', type: 'text', maxlength: 80, placeholder: 'Country', 'aria-label': 'Country' })
    name.value = row.name || (kind === 'sector' ? SECTOR_NAMES[0] : '')
    const weight = el('input', { class: 'input split-weight', type: 'number', min: 0, max: 100, step: 'any', inputmode: 'decimal', 'aria-label': `Weight of ${row.name || kind}, percent` })
    weight.value = row.weight ? String(row.weight) : ''
    const remove = iconButton('close', `Remove ${row.name || kind}`)
    const tr = el('tr', {}, el('td', {}, name), el('td', { class: 'split-weight-cell' }, weight, el('span', { class: 'muted', text: '%' })), el('td', { class: 'split-remove' }, remove))
    remove.addEventListener('click', () => { tr.remove(); check() })
    weight.addEventListener('input', check)
    body.append(tr)
  }
  rows.forEach(addRow)
  const add = el('button', { type: 'button', class: 'button button--small', text: kind === 'sector' ? 'Add a sector' : 'Add a country' })
  add.addEventListener('click', () => { addRow({ name: '', weight: 0 }); check() })
  check()
  return {
    element: el('div', { class: 'split-editor-block' }, el('h3', { class: 'split-title', text: title }),
      el('table', { class: 'split-table' }, body), el('div', { class: 'row' }, add), warning),
    read
  }
}

// mer: the asset's, shown and saved with the split; onMer reloads the page.
interface SectionState { assetId: number, adviser: boolean, saved: Breakdown | null, market: MarketSplit | null, holder: HTMLElement, mer: number | null, onMer: () => void }

function showEditor(state: SectionState, draft: BreakdownInput & { mer?: number | null }, note: string | null): void {
  const asOf = el('input', { class: 'input', type: 'date', value: draft.asOf ?? '', max: today() })
  const mer = el('input', { class: 'input', type: 'number', step: 'any', min: 0, max: 10, inputmode: 'decimal', value: draft.mer ?? state.mer ?? '' })
  const sectors = rowsEditor('By sector', draft.sectors, 'sector')
  const countries = rowsEditor('By country', draft.countries, 'country')
  const holdings = holdingsEditor(draft.holdings)
  const save = el('button', { type: 'button', class: 'button button--small button--primary', text: 'Save' })
  const cancel = el('button', { type: 'button', class: 'button button--small', text: 'Cancel' })
  const status = el('span', { class: 'settings-status', role: 'status' })
  save.addEventListener('click', async () => {
    status.textContent = 'Saving...'
    try {
      const nextMer = mer.value === '' ? null : Number(mer.value)
      state.saved = await saveBreakdown(state.assetId, { asOf: asOf.value || null, source: draft.source, sectors: cleanRows(sectors.read()), countries: cleanRows(countries.read()), holdings: holdings.read() })
      if (nextMer !== state.mer) {
        await updateAsset(state.assetId, { mer: nextMer })
        state.mer = nextMer
        state.onMer()
      }
      showSaved(state)
    } catch (error) {
      status.textContent = errorText(error)
    }
  })
  cancel.addEventListener('click', () => showSaved(state))
  state.holder.replaceChildren(
    note ? el('p', { class: 'split-note', text: note }) : '',
    draft.source ? el('p', { class: 'field-hint', text: `Read from ${sourceLabel(draft.source)}. Check each weight against the fact sheet before you save.` }) : '',
    el('div', { class: 'row' },
      el('label', { class: 'field split-date' }, el('span', { class: 'field-label', text: 'Weights as of' }), asOf),
      el('label', { class: 'field split-date' }, el('span', { class: 'field-label', text: 'MER, % a year' }), mer)),
    el('div', { class: 'split-editors' }, sectors.element, countries.element, holdings.element),
    el('div', { class: 'row' }, save, cancel, status))
}

// Link or file (PDF, spreadsheet); the Adviser's proposal opens in the editor.
function reader(state: SectionState): HTMLElement {
  const link = el('input', { class: 'input', type: 'url', placeholder: 'https://... the fact sheet, holdings file or page', 'aria-label': 'Fact sheet link' })
  const read = el('button', { type: 'button', class: 'button button--small button--primary', text: 'Read' })
  const file = el('input', { type: 'file', accept: 'application/pdf,.pdf,.xlsx,.csv,text/csv', class: 'visually-hidden', 'aria-label': 'Upload the fact sheet or holdings file' })
  const upload = el('button', { type: 'button', class: 'button button--small', text: 'Upload a file' })
  const status = el('p', { class: 'settings-status', role: 'status' })
  const busy = (on: boolean): void => {
    read.disabled = on
    upload.disabled = on
    status.textContent = on ? 'The Adviser is reading the fact sheet. This takes up to a minute.' : status.textContent
  }
  const run = async (ask: () => Promise<Proposal>): Promise<void> => {
    busy(true)
    try {
      const proposal = await ask()
      if (!proposal.sectors.length && !proposal.countries.length && !proposal.holdings.length && proposal.mer === null) {
        status.textContent = `No sector, country or holding weights were found in it.${proposal.note ? ` ${proposal.note}` : ''}`
        busy(false)
        return
      }
      showEditor(state, proposal, proposal.note || null)
    } catch (error) {
      status.textContent = errorText(error)
      busy(false)
    }
  }
  read.addEventListener('click', () => {
    if (!link.value.trim()) { status.textContent = 'Paste the fact sheet\'s link first.'; link.focus(); return }
    void run(() => readFactSheetLink(state.assetId, link.value.trim()))
  })
  link.addEventListener('keydown', (event) => { if (event.key === 'Enter') read.click() })
  upload.addEventListener('click', () => file.click())
  file.addEventListener('change', () => {
    const chosen = file.files?.[0]
    file.value = ''
    if (!chosen) return
    if (chosen.size > MAX_UPLOAD_BYTES) { status.textContent = 'The file is larger than 10 MB.'; return }
    void run(() => readFactSheetFile(state.assetId, chosen))
  })
  return el('div', { class: 'split-reader' },
    el('label', { class: 'field' }, el('span', { class: 'field-label', text: 'Read the issuer\'s fact sheet' }),
      el('span', { class: 'owner-inline split-link' }, link, read)),
    el('div', { class: 'row' }, upload, file),
    status,
    el('p', { class: 'field-hint', text: 'Only the fact sheet\'s text is sent to the Adviser, never your amounts. A PDF, .xlsx or CSV can be up to 10 MB.' }))
}

const UNUSED: Record<string, string> = {
  negative: 'TMX\'s split for this fund has a negative weight (leverage, short positions or hedges), so it is not used.',
  other: 'TMX\'s split for this fund leaves more than 20% unnamed (often a fund that holds other funds), so it is not used.',
  total: 'TMX\'s weights for this fund do not add up to 100%, so they are not used.'
}

function charts(split: { sectors: Weight[], countries: Weight[], holdings?: Breakdown['holdings'] }): HTMLElement {
  return el('div', { class: 'split-charts' },
    split.sectors.length ? weightsChart(split.sectors, 'By sector') : el('p', { class: 'muted', text: 'No sector weights.' }),
    split.countries.length ? weightsChart(split.countries, 'By country') : el('p', { class: 'muted', text: 'No country weights.' }),
    split.holdings?.length ? holdingsList(split.holdings) : '')
}

// Nothing of the owner's: TMX's split when it is usable, else why not, else
// an invitation to read or type one.
function showMarket(state: SectionState): void {
  const { market } = state
  const byHand = el('button', { type: 'button', class: 'button button--small', text: market && !market.reason ? 'Edit' : 'Type it by hand' })
  byHand.addEventListener('click', () => showEditor(state, market && !market.reason
    ? { asOf: null, source: 'TMX Money', sectors: market.sectors, countries: market.countries, holdings: [] }
    : { asOf: null, source: 'By hand', sectors: [], countries: [], holdings: [] }, null))
  if (market && !market.reason) {
    state.holder.replaceChildren(
      el('p', { class: 'split-meta' }, `From TMX Money (Morningstar sectors), fetched ${shortDate(market.fetchedAt)}`),
      charts(market),
      state.adviser ? el('details', { class: 'split-newer' }, el('summary', { text: 'Read the issuer\'s fact sheet instead' }), reader(state)) : '',
      el('div', { class: 'row' }, byHand))
    return
  }
  state.holder.replaceChildren(
    market?.reason ? el('p', { class: 'split-note', text: `${UNUSED[market.reason] ?? 'TMX\'s split for this fund is not used.'} It counts as Not set until you read its fact sheet or type its split.` })
      : el('p', { class: 'muted', text: 'Without a split, this fund\'s value counts as Not set by sector and by country on Holdings.' }),
    state.adviser ? reader(state) : '',
    el('div', { class: 'row' }, byHand))
}

// The split in effect, list by list: the owner's, else TMX's (as the server
// counts it, instruction.md 9.13).
function inEffect(saved: Breakdown, market: MarketSplit | null): Breakdown {
  return {
    ...saved,
    sectors: saved.sectors.length ? saved.sectors : market?.sectors ?? [],
    countries: saved.countries.length ? saved.countries : market?.countries ?? []
  }
}

function filled(saved: Breakdown, market: MarketSplit | null): HTMLElement | '' {
  if (!market) return ''
  const lists = [
    !saved.sectors.length && market.sectors.length ? 'sectors' : '',
    !saved.countries.length && market.countries.length ? 'countries' : ''
  ].filter(Boolean)
  return lists.length ? el('p', { class: 'split-meta', text: `${lists.join(' and ').replace(/^./, (c) => c.toUpperCase())} from TMX Money, fetched ${shortDate(market.fetchedAt)}: the fact sheet gave none.` }) : ''
}

function showSaved(state: SectionState): void {
  const { saved } = state
  if (!saved) {
    showMarket(state)
    return
  }
  const edit = el('button', { type: 'button', class: 'button button--small', text: 'Edit' })
  edit.addEventListener('click', () => showEditor(state, saved, null))
  const usable = Boolean(state.market && !state.market.reason)
  const clear = el('button', { type: 'button', class: 'button button--small button--danger', text: 'Clear' })
  clear.addEventListener('click', async () => {
    if (!window.confirm(usable ? 'Clear your split? TMX\'s split for this fund is used again.' : 'Clear this fund\'s split? Its value goes back to Not set.')) return
    try {
      await deleteBreakdown(state.assetId)
      state.saved = null
      showSaved(state)
    } catch (error) {
      window.alert(errorText(error))
    }
  })
  const stale = isStale(saved.asOf, today())
  const from = sourceLabel(saved.source)
  const newer = el('details', { class: 'split-newer' }, el('summary', { text: 'Read a newer fact sheet' }), reader(state))
  state.holder.replaceChildren(
    el('p', { class: `split-meta${stale ? ' tone-loss' : ''}` },
      saved.asOf ? `As of ${shortDate(saved.asOf)}` : 'No date given', from ? ` · ${from}` : '',
      stale ? el('span', { class: 'kind-badge split-stale', text: 'Older than a year' }) : ''),
    filled(saved, usable ? state.market : null),
    charts(inEffect(saved, usable ? state.market : null)),
    state.adviser ? newer : '',
    el('div', { class: 'row' }, edit, clear))
}

// adviser: the Adviser is set up and on, so a fact sheet can be read.
export function factSheetSection(asset: Asset, options: { adviser: boolean, onMer: () => void }): HTMLElement {
  const holder = el('div', { class: 'split-body' })
  const section = el('section', { class: 'panel split' },
    el('div', { class: 'panel-head' }, el('h2', { text: 'What the fund holds' })), holder)
  getBreakdown(asset.id).then(({ breakdown, market }) => {
    showSaved({ assetId: asset.id, adviser: options.adviser, saved: breakdown, market, holder, mer: asset.mer, onMer: options.onMer })
  }, (error) => holder.replaceChildren(el('p', { class: 'field-error', text: errorText(error) })))
  return section
}
