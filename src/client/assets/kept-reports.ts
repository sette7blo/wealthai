// A company's report: its text kept for Omaha to look up what management
// said, on your server only, its figures read into the years, or both.
// instruction.md 9.10, 9.18.
import { el } from '../shared/dom.js'
import { request } from '../shared/http.js'
import { readAnnualReport } from '../shared/owner-api.js'
import { openSheet } from '../shared/sheet.js'
import type { Asset } from '../shared/wealth-api.js'
import { errorText, field } from './asset-sheets.js'
import { openProposal } from './report-year.js'

export interface KeptReport { id: number, periodEnd: string, title: string, pages: number, characters: number, added: string }

export const listReports = async (assetId: number): Promise<KeptReport[]> => (await request<{ reports: KeptReport[] }>(`/api/assets/${assetId}/reports`)).reports
export const deleteReport = (assetId: number, id: number): Promise<void> => request(`/api/assets/${assetId}/reports/${id}`, { method: 'DELETE' })
const keepReport = (assetId: number, file: File, title: string, periodEnd: string): Promise<{ report: KeptReport, namesCompany: boolean }> =>
  request(`/api/assets/${assetId}/reports?${new URLSearchParams({ title, periodEnd })}`, { method: 'POST', raw: file, headers: { 'Content-Type': 'application/pdf' } })

const WRONG_COMPANY = 'Kept, but the company\'s name is nowhere in it. Is it the right file?'

// "ctc-annual_report-2025.pdf" is a start for a title.
export function titleFrom(name: string): string {
  const title = name.replace(/\.pdf$/i, '').replace(/[_+-]+|%20/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120)
  return title ? title[0].toUpperCase() + title.slice(1) : 'Annual report'
}

interface AddOptions {
  // The newest fiscal year known.
  lastYear: string | null
  // Opened from the years table: its figures are what is wanted.
  figures: boolean
  onYear: () => void
  onKept: (note: string) => void
}

// The year after the newest known, the likeliest to be missing, once ended.
export function nextYear(lastYear: string | null, today: string): string {
  if (!lastYear) return ''
  const next = new Date(`${lastYear}T00:00:00Z`)
  const month = next.getUTCMonth()
  next.setUTCFullYear(next.getUTCFullYear() + 1)
  // February 29 has no day a year later.
  if (next.getUTCMonth() !== month) next.setUTCDate(0)
  const date = next.toISOString().slice(0, 10)
  return date <= today ? date : lastYear
}

// One way in for a report: keep its text, read its figures, or both. The
// text is kept once the year read is known, saved or not.
export function openAddReport(asset: Asset, file: File, options: AddOptions): void {
  const today = new Date().toISOString().slice(0, 10)
  const keep = el('input', { type: 'checkbox', checked: true })
  const read = el('input', { type: 'checkbox', checked: options.figures })
  const title = el('input', { class: 'input', type: 'text', maxlength: 120, required: true, value: titleFrom(file.name) })
  const periodEnd = el('input', { class: 'input', type: 'date', required: true, max: today, value: nextYear(options.lastYear, today) })
  const titleField = field('Title', title, 'What it is: annual report, management\'s discussion, letter to shareholders.', true)
  const yearField = field('Fiscal year ends', periodEnd, 'The year it is about.', true)
  const status = el('p', { class: 'field-hint', role: 'status' })
  const message = el('p', { class: 'field-error', role: 'alert' })
  const add = el('button', { type: 'submit', class: 'button button--accent', text: 'Add the report', form: 'add-report' })
  const choice = (input: HTMLInputElement, name: string, hint: string): HTMLElement =>
    el('label', { class: 'report-choice' }, input, el('span', {}, el('strong', { text: name }), el('small', { class: 'field-hint', text: hint })))
  const form = el('form', { class: 'report-form', id: 'add-report' },
    el('p', { class: 'report-file', text: file.name }),
    el('div', { class: 'report-choices' },
      choice(keep, 'Keep its text', 'Omaha can say what management wrote about spending, risks and mistakes, with the page. Only the text is kept, here on your server; a question sends the few passages that match it.'),
      choice(read, 'Read its figures into the table', 'For a fiscal year the market data does not have yet. The text of its financial statements is sent to your AI provider, never your amounts; it uses AI credits and takes up to two minutes. You check every figure before it is saved.')),
    titleField, yearField, status, message)
  // Reading finds the year itself; without the text, a title has no use.
  const sync = (): void => {
    titleField.hidden = title.disabled = !keep.checked
    yearField.hidden = periodEnd.disabled = !keep.checked || read.checked
    add.disabled = !keep.checked && !read.checked
  }
  keep.addEventListener('change', sync)
  read.addEventListener('change', sync)
  sync()
  const dialog = openSheet({ title: `Add a report, ${asset.symbol}`, content: form, footer: [add] })

  const readFigures = async (): Promise<void> => {
    const proposal = await readAnnualReport(asset.id, file)
    dialog.close()
    let saved = false
    openProposal(asset, proposal, {
      saved: () => { saved = true; if (!keep.checked) options.onYear() },
      closed: (year) => {
        if (!keep.checked) return
        // The year is saved; its text not kept is said, not undone.
        keepReport(asset.id, file, title.value, year)
          .then(({ namesCompany }) => (namesCompany ? '' : WRONG_COMPANY), (error) => `The report's text was not kept: ${errorText(error)}`)
          .then((note) => {
            if (!saved) return options.onKept(note)
            if (note) window.alert(note)
            options.onYear()
          })
      }
    })
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    for (const input of [keep, read, title, periodEnd, add]) input.disabled = true
    message.textContent = ''
    status.textContent = read.checked ? 'Omaha is reading the report\'s financial statements. This takes up to two minutes. You can close this: the figures open when they are ready.' : 'Reading its text...'
    try {
      if (read.checked) await readFigures()
      else {
        const { namesCompany } = await keepReport(asset.id, file, title.value, periodEnd.value)
        dialog.close()
        options.onKept(namesCompany ? '' : WRONG_COMPANY)
      }
    } catch (error) {
      if (!dialog.open) window.alert(`${asset.symbol}'s report was not added: ${errorText(error)}`)
      status.textContent = ''
      message.textContent = errorText(error)
      keep.disabled = read.disabled = false
      sync()
    }
  })
}
