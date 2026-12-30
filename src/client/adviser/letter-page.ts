// Omaha's letter on a year (instruction.md 10.11): what it will rest on and a
// note from the owner before it is written, the text as it comes, then the
// letter under Wealthai's own figures for the year.
import type { PageContext } from '../app/pages.js'
import { benchmarkName } from '../shared/benchmark-name.js'
import { el } from '../shared/dom.js'
import { pct } from '../shared/figures.js'
import { ApiError } from '../shared/http.js'
import { deleteLetter, getLetter, listLetters, stopLetter, writeLetter, type LetterView, type Letters } from '../shared/letters-api.js'
import { onPrivacyChange, privacyOn, shortDate } from '../shared/money.js'
import { pageHeading } from '../shared/page-chrome.js'
import { shareFile } from '../shared/share-file.js'
import { loadingRegion, pageEmpty, pageError, skeleton } from '../shared/page-states.js'
import { letterFile, sharesPdf, type LetterCell } from './letter-pdf.js'
import { basisLine, letterBlocks } from './letter-text.js'
import { maskAmounts } from './persona.js'
import { adviserAvatar } from './sheet.js'
import { waiting } from './waiting.js'

const LOOK_EVERY_MS = 1500
const message = (error: unknown, otherwise: string): string => (error instanceof ApiError ? error.message : otherwise)

function drawText(target: HTMLElement, text: string): void {
  target.replaceChildren(...letterBlocks(privacyOn() ? maskAmounts(text) : text).map((block) => block.kind === 'list'
    ? el('ul', {}, ...block.items.map((item) => el('li', { text: item })))
    : el(block.kind === 'heading' ? 'h2' : 'p', { text: block.text })))
}

// The year's return beside the benchmark's, as they were that day.
function recordCells(view: NonNullable<LetterView['letter']>): (LetterCell & { shown: HTMLElement })[] {
  const { portfolio, benchmark, difference, benchmarkSymbol, partial } = view.record
  if (portfolio === null) return []
  const cell = (label: string, figure: number, toned: boolean): LetterCell & { shown: HTMLElement } => {
    const shown = pct(figure, { signed: true, toned })
    return { label, value: shown.textContent ?? '', tone: toned ? Math.sign(figure) : 0, shown }
  }
  return [
    cell(`Your ${view.year}${partial ? ' (part)' : view.complete ? '' : ' to date'}`, portfolio, true),
    ...(benchmark !== null && benchmarkSymbol ? [cell(benchmarkName({ symbol: benchmarkSymbol }), benchmark, false)] : []),
    ...(difference !== null ? [cell('Gap', difference, true)] : [])
  ]
}

function record(view: NonNullable<LetterView['letter']>): HTMLElement | '' {
  const cells = recordCells(view)
  return cells.length ? el('dl', { class: 'letter-record' }, ...cells.map((cell) => el('div', {}, el('dt', { text: cell.label }), el('dd', {}, cell.shown)))) : ''
}

const dated = (view: NonNullable<LetterView['letter']>): string =>
  `Written ${shortDate(view.writtenOn)} by an AI model from what Wealthai recorded${view.complete ? '' : `, with figures to ${shortDate(view.through)}`}. It can be wrong; the figures at the top are Wealthai's own.`

function letterSheet(view: NonNullable<LetterView['letter']>): { element: HTMLElement, redraw: () => void } {
  const text = el('div', { class: 'letter-text' })
  const redraw = (): void => drawText(text, view.content)
  redraw()
  const element = el('article', { class: 'panel letter' }, record(view), text,
    el('p', { class: 'letter-signature' }, adviserAvatar(), el('strong', { text: 'Omaha' })),
    el('p', { class: 'letter-dated', text: dated(view) }))
  return { element, redraw }
}

export function renderLetter(main: HTMLElement, context: PageContext): () => void {
  const asked = Number(context.params.year) || null
  const print = el('button', { type: 'button', class: 'button button--small', text: sharesPdf() ? 'Save or share as PDF' : 'Print or save as PDF', hidden: true })
  let shown: LetterView['letter'] = null
  // Shared straight from the tap: the device allows it only then.
  print.addEventListener('click', () => {
    if (!sharesPdf() || !shown) { window.print(); return }
    void shareFile(letterFile(shown, { cells: recordCells(shown), text: privacyOn() ? maskAmounts(shown.content) : shown.content, dated: dated(shown) }, navigator.language))
  })
  const body = el('div', { class: 'letter-page' }, loadingRegion('Loading the letter', 'letter-page', skeleton({ height: 88 }), skeleton({ height: 420 })))
  const heading = (year: number | null): HTMLElement => pageHeading(context, { title: year ? `Your ${year} letter` : 'Yearly letters', back: { href: '/', label: 'Overview' }, actions: [print] })
  let title = heading(asked)
  main.append(title, body)
  let gone = false
  let timer = 0
  let redraw: (() => void) | null = null
  let stopClock: (() => void) | null = null
  const stopPrivacy = onPrivacyChange(() => redraw?.())

  // The other years there are, when there is more than one.
  function yearLinks(all: Letters, year: number): HTMLElement | '' {
    const years = [...new Set([...all.letters.map((letter) => letter.year), ...(all.writable ? [all.writable] : [])])].sort((a, b) => b - a)
    return years.length < 2 ? '' : el('nav', { class: 'letter-years', 'aria-label': 'Letters' }, ...years.map((entry) =>
      el('a', { href: `/letters/${entry}`, class: 'chip', 'aria-current': entry === year ? 'page' : null, text: String(entry) })))
  }

  // What it will rest on, the owner's note, and the button.
  function request(view: LetterView, again: boolean): HTMLElement {
    const { basis, span, year } = view
    const status = el('p', { class: 'field-error', role: 'alert', text: view.failed ?? '' })
    if (!view.ready) return el('section', { class: 'panel letter-ask' }, el('p', { text: 'Omaha writes the letter, and it is off. Turn it on in Settings.' }), el('div', { class: 'row' }, el('a', { class: 'button', href: '/settings', text: 'Settings' })))
    const note = el('textarea', { class: 'textarea', id: 'letter-note', rows: 4, maxlength: 2000, placeholder: 'A mistake, something you learned, a decision you keep thinking about...' })
    note.value = view.letter?.note ?? ''
    const write = el('button', { type: 'submit', class: 'button button--accent', text: again ? 'Write it again' : `Write my ${year} letter` })
    const form = el('form', { class: 'letter-form' },
      el('label', { class: 'field' }, el('span', { class: 'field-label', text: `What should Omaha know about your ${year}? (optional)` }), note),
      el('div', { class: 'row' }, write), status,
      el('p', { class: 'field-hint', text: `${again ? 'The new letter takes the place of this one. ' : ''}It can take several minutes, and goes on if you leave the page. Sent to the AI service: your note, your profile, and the year's returns, trades, decisions, reasons, values and company figures. Money amounts only if "Amounts too" is on in Settings.` }))
    form.addEventListener('submit', async (event) => {
      event.preventDefault()
      write.disabled = true
      status.textContent = ''
      try {
        await writeLetter(year, note.value)
        load()
      } catch (error) {
        status.textContent = message(error, 'The letter could not be started.')
        write.disabled = false
      }
    })
    const missing = basis?.withoutReason ?? []
    return el('section', { class: 'panel letter-ask' },
      again ? '' : el('p', { class: 'letter-ask__lead', text: 'Once a year Omaha writes you a letter: how your businesses did, your decisions and whether their reasons hold, what you thought each was worth, the mistakes, and what to watch next year. It is kept here to read again.' }),
      span && !span.complete ? el('p', { text: `${year} is not over: the letter covers it to ${shortDate(span.to)}. You can write it again once the year has ended, until December.` }) : '',
      basis ? el('div', { class: 'letter-basis' },
        el('p', {}, el('strong', { text: 'What it has to go on: ' }), basisLine(basis)),
        missing.length ? el('p', {}, 'The letter is better with your reasons in it. Still to write: ',
          ...missing.flatMap((asset, index) => [index ? ', ' : '', el('a', { href: `/assets/${asset.id}`, text: asset.symbol })]), '.') : '') : '',
      form)
  }

  function writingPanel(view: LetterView): HTMLElement {
    const now = view.writing!
    const text = el('div', { class: 'letter-text', 'aria-live': 'off' })
    const wait = waiting(() => {
      wait.label('Stopping')
      stopLetter(view.year).catch(() => {}).finally(load)
    }, { since: now.elapsedMs, text: 'Reading your year', stopLabel: 'Stop writing' })
    stopClock = wait.stop
    let last = ''
    const show = (next: string): void => {
      last = next
      if (next) wait.label('Writing')
      drawText(text, next)
    }
    redraw = () => show(last)
    show(now.text)
    const look = async (): Promise<void> => {
      try {
        const next = await getLetter(view.year)
        if (gone) return
        if (!next.writing) { load(); return }
        if (next.writing.text !== last) show(next.writing.text)
      } catch {
        // Lost for now; looked at again.
      }
      if (!gone) timer = window.setTimeout(() => { void look() }, LOOK_EVERY_MS)
    }
    timer = window.setTimeout(() => { void look() }, LOOK_EVERY_MS)
    return el('section', { class: 'panel letter' }, text, wait.element, el('p', { class: 'field-hint', text: 'You can leave this page: Omaha goes on writing, and the letter is here when it is done.' }))
  }

  function after(view: LetterView): HTMLElement {
    const letter = view.letter!
    const status = el('p', { class: 'field-error', role: 'alert' })
    const holder = el('div', { class: 'letter-after' })
    const again = el('button', { type: 'button', class: 'button button--small', text: 'Write it again' })
    again.addEventListener('click', () => { again.remove(); holder.append(request(view, true)) })
    const remove = el('button', { type: 'button', class: 'button button--small button--quiet', text: 'Delete this letter' })
    remove.addEventListener('click', async () => {
      if (!window.confirm(`Delete your ${view.year} letter?${view.writable ? '' : ' It cannot be written again.'}`)) return
      try {
        await deleteLetter(view.year)
        context.navigate('/')
      } catch (error) {
        status.textContent = message(error, 'The letter could not be deleted.')
      }
    })
    holder.append(
      letter.note ? el('p', { class: 'letter-note' }, el('strong', { text: 'Your note: ' }), privacyOn() ? maskAmounts(letter.note) : letter.note) : '',
      view.writable && !letter.complete && view.span?.complete ? el('p', { text: `This letter stops at ${shortDate(letter.through)}. The year has ended since: write it again to cover all of it.` }) : '',
      el('div', { class: 'row' }, view.writable ? again : '', remove), status)
    // A new one failed: the one above stands.
    if (view.failed) { again.remove(); holder.append(request(view, true)) }
    return holder
  }

  function load(): void {
    window.clearTimeout(timer)
    stopClock?.()
    stopClock = null
    listLetters().then(async (all) => {
      const year = asked ?? all.writing?.year ?? all.due ?? all.letters[0]?.year ?? all.writable
      if (year === null) {
        if (!gone) body.replaceChildren(pageEmpty({ title: 'No letter yet', description: 'Omaha writes one a year, from December, once you have a trade in the year.' }))
        return
      }
      const view = await getLetter(year)
      if (gone) return
      const next = heading(year)
      title.replaceWith(next)
      title = next
      redraw = null
      shown = view.letter
      print.hidden = !view.letter || Boolean(view.writing)
      const sheet = view.letter && !view.writing ? letterSheet(view.letter) : null
      if (sheet) redraw = sheet.redraw
      body.replaceChildren(yearLinks(all, year), ...(view.writing ? [writingPanel(view)] : sheet ? [sheet.element, after(view)] : [request(view, false)]))
    }).catch((error) => {
      if (gone) return
      body.replaceChildren(error instanceof ApiError && error.status === 404
        ? pageEmpty({ title: 'No letter for that year', action: { label: 'All letters', href: '/letters' } })
        : pageError(message(error, 'The letter could not be loaded.'), load))
    })
  }
  load()

  return () => {
    gone = true
    window.clearTimeout(timer)
    stopClock?.()
    stopPrivacy()
  }
}
