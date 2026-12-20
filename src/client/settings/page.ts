import type { PageContext } from '../app/pages.js'
import { parsePreference, setThemePreference, themePreference, type ThemePreference } from '../app/theme.js'
import { errorText } from '../assets/asset-sheets.js'
import { disclosure } from '../shared/disclosure.js'
import { currencySelect, ECB_CURRENCIES } from '../shared/currency-select.js'
import { el } from '../shared/dom.js'
import { privacyOn, setPrivacy } from '../shared/money.js'
import { wholePercent } from '../shared/check-box.js'
import { pageHeading } from '../shared/page-chrome.js'
import { loadingRegion, pageError, skeleton } from '../shared/page-states.js'
import { choiceGroup } from '../shared/sheet.js'
import { getProfile, listAssets, listCurrencies, updateProfile, type Profile } from '../shared/wealth-api.js'
import { getVersion } from './api.js'
import { accountsSection, accountsSummary } from './accounts.js'
import { adviserSection, adviserSummary } from './adviser.js'
import { apiKeysSection } from './api-keys.js'
import { backupSection } from './backup.js'
import { benchmarkSection, benchmarkSummary } from './benchmark.js'
import { marketDataSection, marketSummary } from './market-data.js'

const APPEARANCE: Array<[ThemePreference, string]> = [['system', 'Match the device'], ['light', 'Light'], ['dark', 'Dark']]

export function appearanceSummary(preference: ThemePreference): string {
  return APPEARANCE.find(([key]) => key === preference)?.[1] ?? 'Match the device'
}

function currencyBody(current: string, currencies: string[], onSaved: (code: string) => void): HTMLElement {
  const control = currencySelect(current, { codes: [...new Set([...ECB_CURRENCIES, ...currencies])] })
  const status = el('span', { class: 'settings-status', role: 'status' })
  control.addEventListener('change', async () => {
    status.textContent = 'Saving...'
    try {
      const profile = await updateProfile({ baseCurrency: control.value })
      status.textContent = 'Saved'
      onSaved(profile.baseCurrency)
    } catch (error) {
      status.textContent = errorText(error)
    }
  })
  return el('div', { class: 'settings-fields' },
    el('label', { class: 'field' }, el('span', { class: 'field-label', text: 'Show totals in' }), control, status),
    el('p', { class: 'field-hint', text: 'Every total is converted at the ECB rate: costs at the rate of the day you paid, values at today\'s rate. So results include currency gains and losses.' }))
}

const LAYOUTS: Array<[string, string]> = [['long', 'Long view'], ['chart', 'Chart first']]

export function overviewSummary(profile: Profile): string {
  return profile.longView ? 'Long view' : 'Chart first, with today\'s change'
}

// How the Overview is laid out, for every device. The long view is the
// default: years before days.
function overviewBody(profile: Profile, onSaved: (profile: Profile) => void): HTMLElement {
  const status = el('span', { class: 'settings-status', role: 'status' })
  const hint = (longView: boolean): string => longView
    ? 'The years first, then the chart since the start. No day\'s change.'
    : 'The value chart first; the total value card adds the day\'s change and your yearly return since the start.'
  const note = el('p', { class: 'field-hint', text: hint(profile.longView) })
  return el('div', { class: 'settings-fields' },
    choiceGroup('Layout', LAYOUTS, profile.longView ? 'long' : 'chart', async (value) => {
      note.textContent = hint(value === 'long')
      status.textContent = 'Saving...'
      try {
        const saved = await updateProfile({ longView: value === 'long' })
        status.textContent = 'Saved'
        onSaved(saved)
      } catch (error) {
        status.textContent = errorText(error)
      }
    }),
    note, status)
}

export function checklistSummary(profile: Profile): string {
  return `Margin of safety ${wholePercent(profile.marginWanted)}`
}

// The discount below the owner's value the checklist's price test wants.
// instruction.md 9.11.
function checklistBody(profile: Profile, onSaved: (profile: Profile) => void): HTMLElement {
  const input = el('input', { class: 'input', type: 'number', min: 0, max: 90, step: 1, inputmode: 'numeric', value: Math.round(profile.marginWanted * 100) }) as HTMLInputElement
  const status = el('span', { class: 'settings-status', role: 'status' })
  input.addEventListener('change', async () => {
    const wanted = Number(input.value)
    if (input.value === '' || !Number.isFinite(wanted) || wanted < 0 || wanted > 90) {
      status.textContent = 'Enter a percentage from 0 to 90'
      return
    }
    status.textContent = 'Saving...'
    try {
      const saved = await updateProfile({ marginWanted: Math.round(wanted) / 100 })
      input.value = String(Math.round(saved.marginWanted * 100))
      status.textContent = 'Saved'
      onSaved(saved)
    } catch (error) {
      status.textContent = errorText(error)
    }
  })
  return el('div', { class: 'settings-fields' },
    el('label', { class: 'field' }, el('span', { class: 'field-label', text: 'Margin of safety I want, %' }), input, status),
    el('p', { class: 'field-hint', text: 'The price passes "Price below your value" only when it is at least this far below the value you set. The margin covers being wrong about the value: 25% is the default, within the range Graham and Buffett used.' }))
}

export function deviceSummary(preference: ThemePreference): string {
  return `${appearanceSummary(preference)}${privacyOn() ? ' · amounts hidden' : ''}`
}

// The theme and hidden amounts: both kept in this browser only.
function deviceBody(onChange: () => void): HTMLElement {
  return el('div', { class: 'settings-fields' },
    choiceGroup('Theme', APPEARANCE, themePreference(), (value) => {
      setThemePreference(parsePreference(value))
      onChange()
    }),
    choiceGroup('Amounts', [['shown', 'Shown'], ['hidden', 'Hidden']], privacyOn() ? 'hidden' : 'shown', (value) => {
      setPrivacy(value === 'hidden')
      onChange()
    }),
    el('p', { class: 'field-hint', text: 'Hidden amounts show as dots; percentages and market prices stay visible. The eye button does the same. Both are kept on this device only, so a phone and a laptop can differ.' }))
}

function aboutBody(onVersion: (version: string) => void): HTMLElement {
  const version = el('dd', { text: '...' })
  getVersion().then((value) => {
    version.textContent = value
    onVersion(value)
  }, () => { version.textContent = 'unknown' })
  return el('div', { class: 'settings-fields' },
    el('dl', { class: 'settings-facts' }, el('dt', { text: 'Version' }), version,
      el('dt', { text: 'Source' }), el('dd', {}, el('a', { href: 'https://github.com/sette7blo/wealthai', target: '_blank', rel: 'noopener noreferrer', text: 'sette7blo/wealthai' }))),
    el('p', { class: 'field-hint', text: 'Wealthai tracks; it does not advise. Figures depend on the transactions you enter and on free price sources that can be late or wrong.' }))
}

export function renderSettings(main: HTMLElement, context: PageContext): void {
  const body = el('div', {}, loadingRegion('Loading settings', 'disclosure-list', ...Array.from({ length: 8 }, () => skeleton({ height: 64 }))))
  main.append(pageHeading(context, { title: 'Settings' }), body)

  const load = (): void => {
    Promise.all([getProfile(), listCurrencies(), listAssets()]).then(([profile, currencies, assets]) => {
      const currency = disclosure('coins', 'Base currency', profile.baseCurrency)
      const benchmark = disclosure('bars', 'Benchmark', benchmarkSummary(profile, assets))
      const overview = disclosure('overview', 'Overview', overviewSummary(profile))
      const checks = disclosure('check', 'Checklist', checklistSummary(profile))
      const market = disclosure('refresh', 'Prices and rates', context.capabilities.marketData ? 'Loading...' : 'Off: prices are set by hand')
      const adviser = disclosure('sparkle', 'Omaha, the AI adviser', adviserSummary(profile, context.capabilities.adviser))
      const device = disclosure('contrast', 'On this device', deviceSummary(themePreference()))
      const keys = disclosure('key', 'API keys', 'Loading...')
      const backup = disclosure('backup', 'Backup', 'Download or restore all Wealthai data')
      const about = disclosure('info', 'About', 'Wealthai')
      currency.body.append(currencyBody(profile.baseCurrency, currencies, (code) => currency.setSummary(code)))
      benchmark.body.append(benchmarkSection(profile, { marketData: context.capabilities.marketData, onSaved: (saved, list) => benchmark.setSummary(benchmarkSummary(saved, list)) }))
      market.body.append(marketDataSection((status) => market.setSummary(marketSummary(status))))
      adviser.body.append(adviserSection(profile, { available: context.capabilities.adviser, onSaved: (saved) => adviser.setSummary(adviserSummary(saved, context.capabilities.adviser)) }))
      checks.body.append(checklistBody(profile, (saved) => checks.setSummary(checklistSummary(saved))))
      overview.body.append(overviewBody(profile, (saved) => overview.setSummary(overviewSummary(saved))))
      device.body.append(deviceBody(() => device.setSummary(deviceSummary(themePreference()))))
      keys.body.append(apiKeysSection((count) => keys.setSummary(count ? `${count} key${count === 1 ? '' : 's'}` : 'No keys yet')))
      backup.body.append(backupSection())
      about.body.append(aboutBody((version) => about.setSummary(`Version ${version}`)))
      // On a phone the tab bar has no Accounts: they are managed here.
      const accounts = disclosure('accounts', 'Accounts', 'Loading...', { open: context.query.get('section') === 'accounts' })
      accounts.body.append(accountsSection(profile.baseCurrency, (count) => accounts.setSummary(accountsSummary(count))))
      body.replaceChildren(el('div', { class: 'disclosure-list' },
        accounts.element,
        currency.element, benchmark.element, overview.element, checks.element, market.element, adviser.element, device.element, keys.element, backup.element, about.element))
    }, (error) => body.replaceChildren(pageError(errorText(error), load)))
  }
  load()
}
