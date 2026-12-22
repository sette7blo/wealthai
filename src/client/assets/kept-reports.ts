// The company reports you kept: Omaha looks up what management said in them.
// Only the text is kept, on your server. instruction.md 9.18.
import { el } from '../shared/dom.js'
import { request } from '../shared/http.js'
import { shortDate } from '../shared/money.js'
import { MAX_REPORT_BYTES } from '../shared/owner-api.js'
import { openSheet } from '../shared/sheet.js'
import { errorText, field } from './asset-sheets.js'

export interface KeptReport { id: number, periodEnd: string, title: string, pages: number, characters: number, added: string }

const listReports = async (assetId: number): Promise<KeptReport[]> => (await request<{ reports: KeptReport[] }>(`/api/assets/${assetId}/reports`)).reports
const deleteReport = (assetId: number, id: number): Promise<void> => request(`/api/assets/${assetId}/reports/${id}`, { method: 'DELETE' })
export const keepReport = (assetId: number, file: File, title: string, periodEnd: string): Promise<{ report: KeptReport, namesCompany: boolean }> =>
  request(`/api/assets/${assetId}/reports?${new URLSearchParams({ title, periodEnd })}`, { method: 'POST', raw: file, headers: { 'Content-Type': 'application/pdf' } })

export const WRONG_COMPANY = 'Kept, but the company\'s name is nowhere in it. Is it the right file?'

// "ctc-annual_report-2025.pdf" is a start for a title.
export function titleFrom(name: string): string {
  const title = name.replace(/\.pdf$/i, '').replace(/[_+-]+|%20/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120)
  return title ? title[0].toUpperCase() + title.slice(1) : 'Annual report'
}

function openKeep(assetId: number, file: File, lastYear: string | null, onKept: (note: string) => void): void {
  const title = el('input', { class: 'input', type: 'text', maxlength: 120, required: true, value: titleFrom(file.name) })
  const periodEnd = el('input', { class: 'input', type: 'date', required: true, max: new Date().toISOString().slice(0, 10), value: lastYear ?? '' })
  const message = el('p', { class: 'field-error', role: 'alert' })
  const save = el('button', { type: 'submit', class: 'button button--accent', text: 'Keep it', form: 'keep-report' })
  const form = el('form', { class: 'form-grid', id: 'keep-report' },
    field('Title', title, 'What it is: annual report, management\'s discussion, letter to shareholders.', true),
    field('Fiscal year ends', periodEnd, 'The year it is about.', true),
    el('div', { class: 'field--wide' }, message))
  const dialog = openSheet({ title: 'Keep a report', content: form, footer: [save] })
  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    save.disabled = true
    message.textContent = ''
    save.textContent = 'Reading it...'
    try {
      const { namesCompany } = await keepReport(assetId, file, title.value, periodEnd.value)
      dialog.close()
      onKept(namesCompany ? '' : WRONG_COMPANY)
    } catch (error) {
      message.textContent = errorText(error)
      save.disabled = false
      save.textContent = 'Keep it'
    }
  })
}

// adviser: Omaha is on, so there is a use for a new one. lastYear: the newest
// fiscal year known, the likeliest to be uploaded.
export function keptReportsBlock(assetId: number, options: { adviser: boolean, lastYear: string | null }): HTMLElement {
  const block = el('div', { class: 'kept-reports' })
  const status = el('p', { class: 'field-hint', role: 'status' })
  const input = el('input', { type: 'file', accept: 'application/pdf,.pdf', class: 'visually-hidden', 'aria-label': 'Choose a report to keep' })
  const add = el('button', { type: 'button', class: 'button button--small', text: 'Keep a report for Omaha' })
  add.addEventListener('click', () => input.click())
  input.addEventListener('change', () => {
    const chosen = input.files?.[0]
    input.value = ''
    if (!chosen) return
    if (chosen.size > MAX_REPORT_BYTES) { status.textContent = 'The file is larger than 25 MB.'; return }
    status.textContent = ''
    openKeep(assetId, chosen, options.lastYear, (note) => {
      status.textContent = note
      load()
    })
  })
  const row = (report: KeptReport): HTMLElement => {
    const remove = el('button', { type: 'button', class: 'button button--small button--quiet', text: 'Delete', 'aria-label': `Delete ${report.title}` })
    remove.addEventListener('click', async () => {
      if (!window.confirm(`Delete the text of "${report.title}"?`)) return
      remove.disabled = true
      try {
        await deleteReport(assetId, report.id)
        load()
      } catch (error) {
        status.textContent = errorText(error)
        remove.disabled = false
      }
    })
    return el('li', { class: 'finding' },
      el('p', { class: 'finding__fact', text: report.title }),
      el('p', { class: 'finding__source', text: `Fiscal year to ${shortDate(report.periodEnd)}, ${report.pages} ${report.pages === 1 ? 'page' : 'pages'}, kept ${shortDate(report.added)}` }),
      remove)
  }
  const load = (): void => {
    listReports(assetId).then((reports) => {
      if (!reports.length && !options.adviser) {
        block.replaceChildren()
        return
      }
      block.replaceChildren(
        el('h3', { class: 'owner-label', text: 'Reports you kept' }),
        reports.length ? el('ul', { class: 'finding-list' }, ...reports.map(row)) : '',
        options.adviser ? el('div', { class: 'row' }, add, input) : '',
        status,
        el('p', { class: 'field-hint', text: 'Omaha looks up what management said about spending, risks and mistakes, and names the report and page. Only the text is kept, here on your server; a question sends the few passages that match it. PDF, up to 25 MB.' }))
    }, (error) => { block.replaceChildren(el('p', { class: 'field-error', text: errorText(error) })) })
  }
  load()
  return block
}
