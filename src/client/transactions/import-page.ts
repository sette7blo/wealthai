// CSV import: choose the account and the file, check every line, then add
// the new ones in one go. instruction.md 8.
import type { PageContext } from '../app/pages.js'
import { errorText, field, select } from '../assets/asset-sheets.js'
import { el, icon } from '../shared/dom.js'
import { ICONS } from '../shared/icons.js'
import { money, quantity, shortDate } from '../shared/money.js'
import { pageHeading } from '../shared/page-chrome.js'
import { pageEmpty, pageError } from '../shared/page-states.js'
import { commitImport, listAccounts, listAssets, previewImport, TYPE_LABELS, type Asset, type ImportPreview } from '../shared/wealth-api.js'

const SAMPLE = 'date,type,symbol,quantity,price,fee,amount,currency,note\n2026-01-15,buy,VWCE.DE,10,130.50,2,,,monthly plan\n2026-03-20,dividend,AAPL,,,0.39,2.60,USD,\n2026-04-01,deposit,,,,,500,EUR,'

function previewTable(preview: ImportPreview, assets: Map<number, Asset>): HTMLElement {
  const rows = preview.rows.map((row) => {
    const t = row.transaction
    const status = row.error ? el('span', { class: 'import-status import-status--error', text: row.error }) : row.duplicate ? el('span', { class: 'import-status', text: 'Already imported' }) : el('span', { class: 'import-status import-status--ok', text: 'New' })
    return el('tr', { class: row.error ? 'import-row--error' : row.duplicate ? 'import-row--duplicate' : '' },
      el('td', { class: 'num', text: String(row.line) }),
      el('td', { text: t ? shortDate(t.date) : '' }),
      el('td', { text: t ? TYPE_LABELS[t.type] : '' }),
      el('td', { text: t?.assetId ? assets.get(t.assetId)?.symbol ?? '' : '' }),
      el('td', { class: 'num', text: t && t.quantity ? quantity(t.quantity) : '' }),
      el('td', { class: 'num', text: t ? (t.price ? money(t.price, t.currency, { isPrice: true }) : t.amount ? money(t.amount, t.currency) : '') : '' }),
      el('td', {}, status))
  })
  return el('div', { class: 'panel import-preview' }, el('table', { class: 'data-table import-table' },
    el('thead', {}, el('tr', {}, ...['Line', 'Date', 'Type', 'Asset', 'Units', 'Price or amount', ''].map((text) => el('th', { scope: 'col', text })))),
    el('tbody', {}, ...rows)))
}

export function renderImport(main: HTMLElement, context: PageContext): void {
  const body = el('div', { class: 'import' })
  main.append(pageHeading(context, { title: 'Import a CSV', back: { href: '/transactions', label: 'Activity' } }), body)

  Promise.all([listAccounts(), listAssets()]).then(([accounts, assetList]) => {
    const assets = new Map(assetList.map((asset) => [asset.id, asset]))
    const open = accounts.filter((account) => !account.archived)
    if (!open.length) {
      body.replaceChildren(pageEmpty({ title: 'Add an account first', description: 'An import adds transactions to one account.', action: { label: 'Add an account', href: '/accounts?add=1' } }))
      return
    }
    const account = select(open.map((entry) => [String(entry.id), entry.name]), String(open[0].id))
    const file = el('input', { type: 'file', accept: '.csv,text/csv,text/plain', class: 'input' })
    const result = el('div', { class: 'stack' })
    let csv = ''

    async function check(): Promise<void> {
      if (!csv) return
      result.replaceChildren(el('p', { class: 'muted', text: 'Checking...' }))
      try {
        const preview = await previewImport(Number(account.value), csv)
        const commit = el('button', { type: 'button', class: 'button button--accent', disabled: preview.errors > 0 || preview.ready === 0, text: preview.ready ? `Add ${preview.ready} transaction${preview.ready === 1 ? '' : 's'}` : 'Nothing new to add' })
        commit.addEventListener('click', async () => {
          commit.disabled = true
          try {
            const done = await commitImport(Number(account.value), csv)
            result.replaceChildren(el('div', { class: 'message message--success' },
              el('strong', { text: `Added ${done.added} transaction${done.added === 1 ? '' : 's'}.` }),
              done.duplicates ? ` ${done.duplicates} were already there.` : ''),
              el('div', { class: 'row' }, el('a', { class: 'button button--primary', href: '/holdings', text: 'See holdings' }), el('a', { class: 'button', href: '/transactions', text: 'See activity' })))
          } catch (error) {
            result.prepend(el('p', { class: 'message message--error', text: errorText(error) }))
            commit.disabled = false
          }
        })
        result.replaceChildren(
          el('p', { class: preview.errors ? 'message message--error' : 'message' },
            el('strong', { text: `${preview.rows.length} line${preview.rows.length === 1 ? '' : 's'} read. ` }),
            `${preview.ready} new, ${preview.duplicates} already imported, ${preview.errors} with errors.`,
            preview.errors ? ' Fix the lines marked below (an unknown asset is added from Holdings or Activity first), then choose the file again.' : '',
            preview.ignoredColumns.length ? ` Columns not used: ${preview.ignoredColumns.join(', ')}.` : ''),
          previewTable(preview, assets),
          el('div', { class: 'row' }, commit))
      } catch (error) {
        result.replaceChildren(el('p', { class: 'message message--error', text: errorText(error) }))
      }
    }

    file.addEventListener('change', async () => {
      const chosen = file.files?.[0]
      if (!chosen) return
      csv = await chosen.text()
      await check()
    })
    account.addEventListener('change', () => void check())

    body.replaceChildren(
      el('section', { class: 'panel' },
        el('div', { class: 'form-grid' }, field('Into account', account), field('CSV file', file)),
        el('details', { class: 'import-help' },
          el('summary', {}, icon(ICONS.info, 16), 'What the file should look like'),
          el('p', { class: 'field-hint', text: 'A header row, then one transaction per line. Wealthai knows common column names (Date, Type or Action, Symbol or Ticker or ISIN, Quantity or Shares, Price, Fee or Commission, Total or Amount, Currency, Note). Dates may be 2026-01-15 or 15/01/2026. A semicolon file may use decimal commas. Each asset must be added before its trades are imported; the symbol matches its symbol, source id or ISIN.' }),
          el('pre', { class: 'import-sample', text: SAMPLE }))),
      result)
  }, (error) => body.replaceChildren(pageError(errorText(error))))
}
