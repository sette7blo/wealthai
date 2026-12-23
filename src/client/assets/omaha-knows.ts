// What Omaha knows about a company beyond its figures: the reports you gave
// it, and what it found on the web with the source, the source's date and
// the day it was checked. A few lines each, opened for the rest; you delete
// what you do not want kept. instruction.md 9.10, 9.12, 9.18.
import { el } from '../shared/dom.js'
import { deleteFinding, listFindings, openAdviser, type Finding } from '../shared/adviser-api.js'
import { infoButton } from '../shared/figures.js'
import { shortDate } from '../shared/money.js'
import { MAX_REPORT_BYTES, removeReportYear } from '../shared/owner-api.js'
import type { Asset } from '../shared/wealth-api.js'
import { errorText } from './asset-sheets.js'
import { deleteReport, listReports, openAddReport, type KeptReport } from './kept-reports.js'

const SHOWN = 4

// One more than fits is shown rather than hidden behind a button.
export const firstShown = <T>(items: T[]): T[] => (items.length > SHOWN + 1 ? items.slice(0, SHOWN) : items)

// A report's text, a year's figures read from one, or both for one fiscal
// year. The figures go with the first text kept of that year.
export interface ReportEntry { periodEnd: string, report: KeptReport | null, figures: boolean }

export function reportEntries(reports: KeptReport[], years: string[]): ReportEntry[] {
  const left = new Set(years)
  const entries: ReportEntry[] = reports.map((report) => ({ periodEnd: report.periodEnd, report, figures: left.delete(report.periodEnd) }))
  return [...entries, ...[...left].map((periodEnd) => ({ periodEnd, report: null, figures: true }))].sort((a, b) => b.periodEnd.localeCompare(a.periodEnd))
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

// A line that opens: when, what, and from where; then its details.
function entry(when: string, what: string, where: string, ...details: HTMLElement[]): HTMLElement {
  return el('li', {}, el('details', { class: 'known' },
    el('summary', {}, el('span', { class: 'known-when', text: when }), el('span', { class: 'known-what', text: what }), el('span', { class: 'known-where', text: where })),
    el('div', { class: 'known-details' }, ...details)))
}

interface KnowsOptions {
  // Omaha is on, so there is a use for a new report.
  adviser: boolean
  // Fiscal years read from a report, and the newest one known.
  reportYears: string[]
  lastYear: string | null
  // A year was added or removed: the figures and tests change.
  onYears: () => void
}

// Fills the section, hidden while there is nothing to show or to do. addYear
// is the years table's own way to add a report.
export function omahaKnows(asset: Asset, section: HTMLElement, options: KnowsOptions): { addYear: HTMLElement | '' } {
  let reports: KeptReport[] = []
  let findings: Finding[] = []
  let all = false
  const status = el('p', { class: 'field-hint', role: 'status' })
  const body = el('div', { class: 'known-body' })

  // Deletes, then draws again; a failure is said and changes nothing.
  const remover = (text: string, label: string, question: string | null, action: () => Promise<void>): HTMLElement => {
    const button = el('button', { type: 'button', class: 'button button--small button--quiet', text, 'aria-label': label })
    button.addEventListener('click', async () => {
      if (question && !window.confirm(question)) return
      button.disabled = true
      status.textContent = ''
      try {
        await action()
      } catch (error) {
        status.textContent = errorText(error)
        button.disabled = false
      }
    })
    return button
  }

  const reportLine = ({ periodEnd, report, figures }: ReportEntry): HTMLElement => {
    const year = periodEnd.slice(0, 4)
    const facts = [report ? `${report.pages} ${report.pages === 1 ? 'page' : 'pages'}` : '', report && figures ? 'text kept, figures in the table' : report ? 'text kept' : 'figures in the table, text not kept'].filter(Boolean).join(', ')
    return entry(`Fiscal ${year}`, report?.title ?? 'Annual report', facts[0].toUpperCase() + facts.slice(1),
      el('p', { text: `Fiscal year to ${shortDate(periodEnd)}${report ? `, text kept ${shortDate(report.added)}` : ''}.${figures ? ' The figures are those you checked; the market data\'s take their place once it has that year.' : ''}` }),
      el('div', { class: 'row' },
        report ? remover('Delete its text', `Delete the text of ${report.title}`, `Delete the text of "${report.title}"?`, async () => {
          await deleteReport(asset.id, report.id)
          reports = reports.filter((other) => other.id !== report.id)
          draw()
        }) : '',
        figures ? remover(`Remove fiscal ${year}'s figures`, `Remove fiscal ${year}'s figures from the table`, `Remove the fiscal year ending ${shortDate(periodEnd)} read from the report?`, async () => {
          await removeReportYear(asset.id, periodEnd)
          options.onYears()
        }) : ''))
  }

  const findingLine = (finding: Finding): HTMLElement => {
    const ask = el('button', { type: 'button', class: 'button button--small', text: 'Ask Omaha about this' })
    ask.addEventListener('click', () => openAdviser({ focus: { kind: 'asset', id: asset.id }, question: `You found this: "${finding.fact}" What does it mean for the business over the long run?` }))
    return entry(finding.published ? shortDate(finding.published) : 'No date', finding.fact, hostOf(finding.url),
      el('p', {}, el('a', { href: finding.url, target: '_blank', rel: 'noopener noreferrer nofollow', text: finding.title ?? hostOf(finding.url) }),
        `. ${finding.published ? '' : 'No date on the source. '}Checked ${shortDate(finding.checked)}.`),
      el('div', { class: 'row' }, options.adviser ? ask : '',
        remover('Delete', `Delete: ${finding.fact}`, null, async () => {
          await deleteFinding(finding.id)
          findings = findings.filter((other) => other.id !== finding.id)
          draw()
        })))
  }

  const draw = (): void => {
    const entries = reportEntries(reports, options.reportYears)
    const shown = all ? findings : firstShown(findings)
    const more = el('button', { type: 'button', class: 'button button--small', text: `Show all ${findings.length}` })
    more.addEventListener('click', () => {
      all = true
      draw()
      body.querySelectorAll<HTMLElement>('.known-found summary')[SHOWN]?.focus()
    })
    body.replaceChildren(
      ...(entries.length ? [el('div', { class: 'owner-block' }, el('h3', { class: 'owner-label', text: 'Your reports' }), el('ul', { class: 'known-list' }, ...entries.map(reportLine)))] : []),
      ...(findings.length ? [el('div', { class: 'owner-block' }, el('h3', { class: 'owner-label', text: 'Found online' }),
        el('ul', { class: 'known-list known-found' }, ...shown.map(findingLine)),
        shown.length < findings.length ? el('div', { class: 'row' }, more) : '')] : []),
      ...(entries.length || findings.length ? [] : [el('p', { class: 'muted known-empty', text: 'Nothing yet. Add the company\'s annual report and Omaha can say what management wrote in it. What Omaha finds online while it answers you is kept here too.' })]))
    section.hidden = !options.adviser && !entries.length && !findings.length
  }

  const loadReports = (): Promise<void> => listReports(asset.id).then((list) => { reports = list }, (error) => { status.textContent = errorText(error) })

  // Pick the file first, then say what to do with it.
  const adder = (text: string, quiet: boolean, figures: boolean): HTMLElement => {
    const input = el('input', { type: 'file', accept: 'application/pdf,.pdf', hidden: true })
    const button = el('button', { type: 'button', class: `button button--small${quiet ? ' button--quiet' : ''}`, text })
    button.addEventListener('click', () => input.click())
    input.addEventListener('change', () => {
      const file = input.files?.[0]
      input.value = ''
      if (!file) return
      if (file.size > MAX_REPORT_BYTES) return window.alert('The file is larger than 25 MB.')
      openAddReport(asset, file, {
        lastYear: options.lastYear, figures, onYear: options.onYears,
        onKept: (note) => { void loadReports().then(() => { status.textContent = note; draw() }) }
      })
    })
    return el('span', { class: 'report-add' }, button, input)
  }

  section.replaceChildren(
    el('div', { class: 'panel-head' },
      el('h2', { class: 'owner-title' }, 'What Omaha knows', infoButton('what Omaha knows', 'Reports you add, and what Omaha found online while answering you, each with its source and dates. Omaha reads these before it searches again, and searches again when one is too old for the question. It is kept on your server; delete what you do not want kept.')),
      options.adviser ? adder('Add a report', false, false) : ''),
    body, status)
  void Promise.all([loadReports(), listFindings(asset.id).then((list) => { findings = list }, () => {})]).then(draw)
  return { addYear: options.adviser ? adder('Add a year from a report', true, true) : '' }
}
