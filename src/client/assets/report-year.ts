// A fiscal year read from the company's annual report, for a year the market
// data does not have yet: the owner uploads the PDF, Omaha reads its
// financial statements, and the owner checks every figure before Save. The
// year counts at once in the years table, the checklist and per-share
// figures, until the market data has it. instruction.md 9.10.
import { el } from '../shared/dom.js'
import { openSheet } from '../shared/sheet.js'
import { shortDate } from '../shared/money.js'
import {
  MAX_REPORT_BYTES, readAnnualReport, removeReportYear, saveReportYear,
  type ReportField, type ReportFigures, type ReportProposal
} from '../shared/owner-api.js'
import { keepReport } from './kept-reports.js'
import { errorText, field } from './asset-sheets.js'

const MILLION = 1_000_000

// In the statements' order; each with what to look for in the report.
const GROUPS: Array<[string, Array<[ReportField, string, string?]>]> = [
  ['Income statement', [
    ['revenue', 'Revenue'],
    ['grossProfit', 'Gross profit', 'Only when the income statement prints it'],
    ['operatingEarnings', 'Operating earnings'],
    ['interestExpense', 'Interest or finance costs'],
    ['pretaxIncome', 'Income before taxes'],
    ['incomeTax', 'Income tax', 'Below zero for a recovery'],
    ['netIncome', 'Net income', 'Attributable to shareholders; below zero for a loss'],
    ['normalizedIncome', 'Before one-time items', 'Only when the report states an adjusted net income']
  ]],
  ['Balance sheet', [
    ['totalAssets', 'Total assets'],
    ['plantAndEquipment', 'Property and equipment', 'Net, with right-of-use assets'],
    ['equity', 'Shareholders\' equity'],
    ['longTermDebt', 'Long-term debt', 'Without leases'],
    ['shortTermDebt', 'Debt due within a year', 'Without leases'],
    ['leasesDue', 'Lease liabilities due within a year'],
    ['sharesOutstanding', 'Shares outstanding at year end', 'Common shares, in millions; not the average']
  ]],
  ['Cash flows', [
    ['operatingCashFlow', 'Cash from operations'],
    ['capitalExpenditures', 'Capital spending', 'Property, equipment and intangibles'],
    ['depreciation', 'Depreciation and amortization'],
    ['workingCapitalChange', 'Change in working capital', 'As signed in the cash flow statement'],
    ['stockIssuedOrBought', 'Shares issued less bought back', 'Below zero when more were bought back'],
    ['dividendsPaid', 'Dividends paid', 'To common shareholders']
  ]]
]

export const FIELD_COUNT = GROUPS.reduce((sum, [, fields]) => sum + fields.length, 0)

const today = (): string => new Date().toISOString().slice(0, 10)

// Amounts are typed in millions; a blank is unknown.
export function toMillions(value: number | undefined): string {
  return value === undefined ? '' : String(Math.round(value / 1000) / 1000)
}

export function fromMillions(text: string): number | undefined {
  if (text.trim() === '') return undefined
  const value = Number(text.replace(/[,\s]/g, ''))
  return Number.isFinite(value) ? Math.round(value * MILLION) : undefined
}

function openProposal(assetId: number, proposal: ReportProposal, chosen: File, onSaved: () => void): void {
  const periodEnd = el('input', { class: 'input', type: 'date', value: proposal.periodEnd, max: today(), required: true })
  const inputs = new Map<ReportField, HTMLInputElement>()
  const groups = GROUPS.map(([title, fields]) => el('fieldset', { class: 'report-group' },
    el('legend', { class: 'owner-label', text: title }),
    el('div', { class: 'form-grid' }, ...fields.map(([key, label, hint]) => {
      const input = el('input', { class: 'input', type: 'text', inputmode: 'decimal', value: toMillions(proposal.figures[key]), placeholder: 'Not given' })
      inputs.set(key, input)
      const derived = proposal.derived.includes(key) ? 'Worked out: income before taxes plus interest' : null
      return field(label, input, [hint, derived].filter(Boolean).join('. ') || undefined)
    }))))
  const message = el('p', { class: 'field-error', role: 'alert', text: proposal.problem ?? '' })
  const save = el('button', { type: 'submit', class: 'button button--accent', text: 'Save the year', form: 'report-year' })
  save.disabled = Boolean(proposal.problem)
  const keep = el('input', { type: 'checkbox', checked: true })
  const form = el('form', { class: 'report-form', id: 'report-year' },
    proposal.note ? el('p', { class: 'split-note', text: proposal.note }) : '',
    el('p', { class: 'field-hint', text: `Read from the report's financial statements. Amounts in millions of ${proposal.currency}. Check each one against the report before you save; leave a figure blank when the report does not give it.` }),
    field('Fiscal year ends', periodEnd),
    ...groups,
    el('label', { class: 'check' }, keep, el('span', {}, 'Keep the report\'s text', el('small', { class: 'field-hint', text: 'Omaha can then look up what management said in it.' }))),
    message)
  const dialog = openSheet({ title: 'Check the year read', content: form, footer: [save] })
  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    const figures: ReportFigures = {}
    for (const [key, input] of inputs) {
      const value = fromMillions(input.value)
      if (value !== undefined) figures[key] = value
    }
    save.disabled = true
    try {
      await saveReportYear(assetId, { periodEnd: periodEnd.value, currency: proposal.currency, figures })
      // The year is saved; its text not kept is said, not undone.
      if (keep.checked) await keepReport(assetId, chosen, 'Annual report', periodEnd.value).catch((error) => window.alert(`The year is saved, but the report's text was not kept: ${errorText(error)}`))
      dialog.close()
      onSaved()
    } catch (error) {
      message.textContent = errorText(error)
      save.disabled = false
    }
  })
}

// The upload: a button, a status line and a hint on what is sent.
export function reportReader(assetId: number, onSaved: () => void): HTMLElement {
  const file = el('input', { type: 'file', accept: 'application/pdf,.pdf', class: 'visually-hidden', 'aria-label': 'Upload the annual report' })
  const upload = el('button', { type: 'button', class: 'button button--small', text: 'Read an annual report' })
  const status = el('p', { class: 'settings-status', role: 'status' })
  upload.addEventListener('click', () => file.click())
  file.addEventListener('change', async () => {
    const chosen = file.files?.[0]
    file.value = ''
    if (!chosen) return
    if (chosen.size > MAX_REPORT_BYTES) { status.textContent = 'The file is larger than 25 MB.'; return }
    upload.disabled = true
    status.textContent = 'Omaha is reading the report\'s financial statements. This takes up to two minutes.'
    try {
      const proposal = await readAnnualReport(assetId, chosen)
      status.textContent = ''
      openProposal(assetId, proposal, chosen, onSaved)
    } catch (error) {
      status.textContent = errorText(error)
    }
    upload.disabled = false
  })
  return el('div', { class: 'report-reader' },
    el('div', { class: 'row' }, upload, file),
    status,
    el('p', { class: 'field-hint', text: 'For a fiscal year the market data does not have yet: upload the company\'s annual report or year-end statements (PDF, up to 25 MB). Only the text of its financial statements is sent to Omaha, never your amounts.' }))
}

// Under the years table: which years came from a report, each removable.
export function reportYearsNote(assetId: number, years: string[], onRemoved: () => void): HTMLElement | '' {
  if (!years.length) return ''
  return el('div', { class: 'report-years' }, ...years.map((periodEnd) => {
    const remove = el('button', { type: 'button', class: 'button button--small button--quiet', text: `Remove fiscal ${periodEnd.slice(0, 4)}` })
    remove.addEventListener('click', async () => {
      if (!window.confirm(`Remove the fiscal year ending ${shortDate(periodEnd)} read from the report?`)) return
      try {
        await removeReportYear(assetId, periodEnd)
        onRemoved()
      } catch (error) {
        window.alert(errorText(error))
      }
    })
    return el('p', { class: 'field-hint report-year-line' },
      `Fiscal ${periodEnd.slice(0, 4)} (ending ${shortDate(periodEnd)}) is read from the company's report you checked; the market data's figures take its place once it has that year. `,
      remove)
  }))
}
