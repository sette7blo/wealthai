// Dots, what Omaha is doing, the time so far, and Stop: under an answer or a
// letter being written.
import { el } from '../shared/dom.js'
import { THINKING } from './persona.js'

const elapsed = (ms: number): string => {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

export function waiting(onStop: () => void, { since = 0, text = THINKING, stopLabel = 'Stop answering' }: { since?: number, text?: string, stopLabel?: string } = {}): { element: HTMLElement, label: (text: string) => void, stop: () => void } {
  const label = el('span', { text })
  const time = el('span', { class: 'adviser-waiting__time', 'aria-hidden': 'true', text: elapsed(since) })
  const stop = el('button', { class: 'button button--small button--quiet', type: 'button', text: 'Stop', 'aria-label': stopLabel })
  stop.addEventListener('click', onStop)
  const element = el('div', { class: 'adviser-waiting', role: 'status' },
    el('span', { class: 'adviser-dots', 'aria-hidden': 'true' }, el('span'), el('span'), el('span')), label, time, stop)
  const started = Date.now() - since
  const timer = window.setInterval(() => { time.textContent = elapsed(Date.now() - started) }, 1000)
  return { element, label: (value) => { if (label.textContent !== value) label.textContent = value }, stop: () => window.clearInterval(timer) }
}
