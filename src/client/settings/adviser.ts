// Omaha's switches: on or off, whether amounts are sent, and whether news is
// looked up ahead of time.
// instruction.md, Omaha; security.md says the same about what is sent.
import { errorText } from '../assets/asset-sheets.js'
import { el } from '../shared/dom.js'
import { shortDate } from '../shared/money.js'
import { choiceGroup } from '../shared/sheet.js'
import { monthLines } from '../shared/ai-cost.js'
import { getAiUsage, getNewsStatus, PROFILE_EVENT, type NewsStatus } from '../shared/adviser-api.js'
import { updateProfile, type Profile, type ProfileChanges } from '../shared/wealth-api.js'

export function adviserSummary(profile: Profile, available: boolean): string {
  if (!available) return 'Not set up'
  if (!profile.adviser) return 'Off'
  return profile.adviserAmounts ? 'On · amounts sent' : 'On · ratios only'
}

// What turning the news on means, and how it went once it is on.
export function newsLines(news: NewsStatus, on: boolean): string[] {
  const { stocks, perNight, last, failed } = news
  const often = stocks === 1 ? 'one search a week' : `up to ${stocks} searches a week`
  const lines = [`Omaha looks up news on each stock you hold once a week, at most ${perNight} a night, so your questions wait less. Only the company's name is sent. Your AI provider charges for each search${stocks ? `: with what you hold now, ${often}` : ''}.`]
  if (on) lines.push(last ? `Last looked up: ${last.symbol}, ${shortDate(last.date)}.` : 'Nothing looked up yet; it starts tonight.')
  if (on && failed.length) lines.push(`The last search failed for ${failed.join(', ')}. It is tried again in a day or more.`)
  return lines
}

export function adviserSection(profile: Profile, options: { available: boolean, onSaved: (profile: Profile) => void }): HTMLElement {
  const holder = el('div', { class: 'settings-fields' })
  if (!options.available) {
    holder.append(el('p', { class: 'field-hint', text: 'Omaha, named for Warren Buffett\'s home town, is an optional chat with an AI model (xAI\'s Grok by default) that reads your portfolio and answers questions the way Warren Buffett thinks about owning businesses. To set it up, give the server an API key and a model (Omaha in the configuration guide), then turn it on here. Everything else in Wealthai works without it.' }))
    return holder
  }
  // What it cost, by the provider's own count; nothing until it was used.
  const cost = el('div', { class: 'settings-ai-cost' })
  getAiUsage().then(({ since, current, previous }) => {
    if (!since) return
    cost.replaceChildren(el('strong', { text: 'What it costs' }),
      ...[...monthLines(current, 'This month'), ...(previous.requests ? monthLines(previous, 'Last month').slice(0, 1) : [])].map((text) => el('p', { text })),
      el('p', { class: 'field-hint', text: `Counted since ${shortDate(since)}, as your AI provider reports it. Its own usage page has the final word; it may add a small fee for each web search.` }))
  }, () => {})
  const status = el('span', { class: 'settings-status', role: 'status' })
  let current = profile
  const save = async (changes: ProfileChanges): Promise<void> => {
    status.textContent = 'Saving...'
    try {
      current = await updateProfile(changes)
      status.textContent = 'Saved'
      options.onSaved(current)
      // The dock shows or hides itself without a reload.
      window.dispatchEvent(new CustomEvent<Profile>(PROFILE_EVENT, { detail: current }))
      draw()
    } catch (error) {
      status.textContent = errorText(error)
    }
  }
  let news: NewsStatus | null = null
  const draw = (): void => {
    holder.replaceChildren(
      choiceGroup('Omaha', [['off', 'Off'], ['on', 'On']], current.adviser ? 'on' : 'off', (value) => { void save({ adviser: value === 'on' }) }),
      el('p', { class: 'field-hint', text: 'When on, each question you ask is sent to the AI service with the figures it reads to answer. Nothing is sent while it is off, and it never records, changes or deletes anything. Your conversations are kept here, in your database and backups, until you delete them.' }),
      choiceGroup('What it may see', [['ratios', 'Ratios only'], ['amounts', 'Amounts too']], current.adviserAmounts ? 'amounts' : 'ratios', (value) => { void save({ adviserAmounts: value === 'amounts' }) }),
      el('p', { class: 'field-hint', text: current.adviserAmounts
        ? 'Amounts too: also your values, costs, units, cash, dividends received, transaction amounts and notes, in your currency.'
        : 'Ratios only: weights, returns, yields, the companies\' figures, prices, your value per share and why you own each one; never your values, costs, units, cash, dividends received, transaction amounts or notes.' }),
      ...(news?.available && current.adviser
        ? [choiceGroup('News ahead of time', [['off', 'Off'], ['on', 'On']], current.adviserNews ? 'on' : 'off', (value) => { void save({ adviserNews: value === 'on' }) }),
            ...newsLines(news, current.adviserNews).map((text) => el('p', { class: 'field-hint', text }))]
        : []),
      status, cost)
  }
  draw()
  getNewsStatus().then((answer) => { news = answer; draw() }, () => {})
  return holder
}
