// Your profile: what Omaha reads in every conversation (docs/omaha.md, What
// Omaha knows). Your goals, horizon, circle of competence and rules in your
// own words, the cash cushion and margin of safety you want, the notes you
// accepted from Omaha, and the ones it proposed that wait for you.
import { errorText } from '../assets/asset-sheets.js'
import { wholePercent } from '../shared/check-box.js'
import { el } from '../shared/dom.js'
import { acceptProposal, dismissProposal, updateProfile, type Profile, type ProfileChanges } from '../shared/wealth-api.js'

const TEXTS: Array<[keyof Pick<Profile, 'goals' | 'horizon' | 'circle' | 'rules'>, string, string]> = [
  ['goals', 'Goals', 'What the money is for, for example: retire at 60 on the dividends; never sell in a downturn.'],
  ['horizon', 'Horizon', 'How long before you need it, for example: 20 years, no withdrawals before then.'],
  ['circle', 'Circle of competence', 'Businesses you understand and ones you avoid, for example: insurance and retail I know; no biotech, no airlines.'],
  ['rules', 'My own rules', 'For example: no position above 20%; buy only below my value; never on margin.']
]

export function profileSummary(profile: Profile): string {
  const written = TEXTS.filter(([key]) => profile[key]).length
  const parts = [written ? `${written} of 4 written` : 'Not filled in', `margin of safety ${wholePercent(profile.marginWanted)}`]
  if (profile.notes.length) parts.push(`${profile.notes.length} note${profile.notes.length === 1 ? '' : 's'}`)
  if (profile.proposals.length) parts.push(`${profile.proposals.length} waiting`)
  return parts.join(', ')
}

// A percentage field, 0 to 90; blank only when allowed.
function percentInput(value: number | null): HTMLInputElement {
  return el('input', { class: 'input', type: 'number', min: 0, max: 90, step: 1, inputmode: 'numeric', value: value === null ? '' : Math.round(value * 100) }) as HTMLInputElement
}

export function profileSection(start: Profile, onSaved: (profile: Profile) => void): HTMLElement {
  let profile = start
  const status = el('span', { class: 'settings-status', role: 'status' })
  const lists = el('div', { class: 'settings-fields' })

  async function save(changes: ProfileChanges): Promise<void> {
    status.textContent = 'Saving...'
    try {
      profile = await updateProfile(changes)
      status.textContent = 'Saved'
      onSaved(profile)
      drawLists()
    } catch (error) {
      status.textContent = errorText(error)
    }
  }

  const texts = TEXTS.map(([key, label, placeholder]) => {
    const area = el('textarea', { class: 'textarea', rows: 3, maxlength: 2000, placeholder }) as HTMLTextAreaElement
    area.value = profile[key]
    area.addEventListener('change', () => { void save({ [key]: area.value }) })
    return el('label', { class: 'field' }, el('span', { class: 'field-label', text: label }), area)
  })

  const cushion = percentInput(profile.cashCushion)
  cushion.addEventListener('change', () => {
    if (cushion.value === '') return void save({ cashCushion: null })
    const wanted = Number(cushion.value)
    if (!Number.isFinite(wanted) || wanted < 0 || wanted > 90) status.textContent = 'Enter a percentage from 0 to 90, or leave it blank'
    else void save({ cashCushion: Math.round(wanted) / 100 })
  })
  const largest = percentInput(profile.largestShare)
  largest.addEventListener('change', () => {
    if (largest.value === '') return void save({ largestShare: null })
    const wanted = Number(largest.value)
    if (!Number.isFinite(wanted) || wanted < 1 || wanted > 90) status.textContent = 'Enter a percentage from 1 to 90, or leave it blank'
    else void save({ largestShare: Math.round(wanted) / 100 })
  })
  const margin = percentInput(profile.marginWanted)
  margin.addEventListener('change', () => {
    const wanted = Number(margin.value)
    if (margin.value === '' || !Number.isFinite(wanted) || wanted < 0 || wanted > 90) status.textContent = 'Enter a percentage from 0 to 90'
    else void save({ marginWanted: Math.round(wanted) / 100 })
  })

  // A proposal's Remember or Dismiss, then the lists drawn again.
  const settle = (action: () => Promise<Profile>) => async (): Promise<void> => {
    status.textContent = 'Saving...'
    try {
      profile = await action()
      status.textContent = 'Saved'
      onSaved(profile)
      drawLists()
    } catch (error) {
      status.textContent = errorText(error)
    }
  }

  function drawLists(): void {
    const waiting = profile.proposals.map((proposal) => el('li', { class: 'profile-note' },
      el('span', { text: proposal.text }),
      el('span', { class: 'profile-note__actions' },
        button('Remember', 'button button--small button--primary', settle(() => acceptProposal(proposal.id))),
        button('Dismiss', 'button button--small button--quiet', settle(() => dismissProposal(proposal.id))))))
    const notes = profile.notes.map((note) => el('li', { class: 'profile-note' },
      el('span', { text: note.text }),
      el('span', { class: 'profile-note__actions' },
        button('Remove', 'button button--small button--quiet', () => { void save({ notes: profile.notes.filter((entry) => entry.id !== note.id).map((entry) => entry.id) }) }))))
    lists.replaceChildren(
      ...(waiting.length ? [el('h4', { class: 'field-label', text: 'Omaha suggests remembering' }), el('ul', { class: 'profile-notes' }, ...waiting)] : []),
      el('h4', { class: 'field-label', text: 'What Omaha has learned' }),
      notes.length ? el('ul', { class: 'profile-notes' }, ...notes) : el('p', { class: 'field-hint', text: 'Nothing yet. When you tell Omaha something lasting about yourself, it can propose a note here; it is kept only when you press Remember.' }))
  }
  drawLists()

  return el('div', { class: 'settings-fields' },
    el('p', { class: 'field-hint', text: 'Omaha reads this in every conversation and holds you to it. It is sent to the AI provider whenever Omaha is on, even with ratios only, so write no amounts here unless Omaha may see them.' }),
    ...texts,
    el('label', { class: 'field' }, el('span', { class: 'field-label', text: 'Cash cushion I want, % of the portfolio' }), cushion),
    el('label', { class: 'field' }, el('span', { class: 'field-label', text: 'Margin of safety I want, %' }), margin),
    el('p', { class: 'field-hint', text: 'The checklist\'s "Price below your value" passes only when the price is at least this far below the value you set: 25% by default, within the range Graham and Buffett used.' }),
    el('label', { class: 'field' }, el('span', { class: 'field-label', text: 'Largest share for one holding, % of the portfolio' }), largest),
    el('p', { class: 'field-hint', text: 'The Overview tells you when a holding that is not a fund grows past it. Blank for none; a holding can have its own on its page.' }),
    status,
    lists)
}

function button(text: string, className: string, onClick: () => void): HTMLButtonElement {
  const element = el('button', { class: className, type: 'button', text }) as HTMLButtonElement
  element.addEventListener('click', onClick)
  return element
}
