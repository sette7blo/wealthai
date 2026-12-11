// A short list of figures on an asset's page: a label with its explanation,
// the figure, and a few words under it. Quieter than tiles: one column of
// facts, read top to bottom. instruction.md 10.3.
import { el } from '../shared/dom.js'
import { infoButton } from '../shared/figures.js'

export interface Fact { label: string, value: HTMLElement | string, sub?: string | null, info?: string }

export function factList(facts: Fact[]): HTMLElement {
  return el('dl', { class: 'fact-list' }, ...facts.map((fact) => el('div', { class: 'fact' },
    el('dt', {}, fact.label, fact.info ? infoButton(fact.label, fact.info) : ''),
    el('dd', {}, typeof fact.value === 'string' ? el('span', { class: 'num', text: fact.value }) : fact.value,
      fact.sub ? el('small', { text: fact.sub }) : ''))))
}
