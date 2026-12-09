import type { PageContext } from '../app/pages.js'
import { parsePreference, setThemePreference, themePreference, type ThemePreference } from '../app/theme.js'
import { errorText } from '../assets/asset-sheets.js'
import { disclosure } from '../shared/disclosure.js'
import { currencySelect, ECB_CURRENCIES } from '../shared/currency-select.js'
import { el } from '../shared/dom.js'
import { privacyOn, setPrivacy } from '../shared/money.js'
import { pageHeading } from '../shared/page-chrome.js'
import { loadingRegion, pageError, skeleton } from '../shared/page-states.js'
import { choiceGroup } from '../shared/sheet.js'
import { getProfile, listAssets, listCurrencies, updateProfile } from '../shared/wealth-api.js'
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

function appearanceBody(onChange: (preference: ThemePreference) => void): HTMLElement {
  return el('div', { class: 'settings-fields' },
    choiceGroup('Theme', APPEARANCE, themePreference(), (value) => {
      const preference = parsePreference(value)
      setThemePreference(preference)
      onChange(preference)
    }),
    el('p', { class: 'field-hint', text: 'Saved on this device only, so a phone and a laptop can differ.' }))
}

function privacyBody(): HTMLElement {
  return el('div', { class: 'settings-fields' },
    choiceGroup('Amounts', [['shown', 'Shown'], ['hidden', 'Hidden']], privacyOn() ? 'hidden' : 'shown', (value) => setPrivacy(value === 'hidden')),
    el('p', { class: 'field-hint', text: 'Hidden amounts show as dots, on this device only; percentages and market prices stay visible. The eye button in the menu does the same.' }))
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
  const body = el('div', {}, loadingRegion('Loading settings', 'disclosure-list', ...Array.from({ length: 7 }, () => skeleton({ height: 64 }))))
  main.append(pageHeading(context, { title: 'Settings' }), body)

  const load = (): void => {
    Promise.all([getProfile(), listCurrencies(), listAssets()]).then(([profile, currencies, assets]) => {
      const currency = disclosure('coins', 'Base currency', profile.baseCurrency)
      const benchmark = disclosure('bars', 'Benchmark', benchmarkSummary(profile, assets))
      const market = disclosure('refresh', 'Prices and rates', context.capabilities.marketData ? 'Loading...' : 'Off: prices are set by hand')
      const adviser = disclosure('sparkle', 'Adviser', adviserSummary(profile, context.capabilities.adviser))
      const privacy = disclosure(privacyOn() ? 'eyeOff' : 'eye', 'Privacy', privacyOn() ? 'Amounts hidden on this device' : 'Amounts shown')
      const appearance = disclosure('contrast', 'Appearance', appearanceSummary(themePreference()))
      const keys = disclosure('key', 'API keys', 'Loading...')
      const backup = disclosure('backup', 'Backup', 'Download or restore all Wealthai data')
      const about = disclosure('info', 'About', 'Wealthai')
      currency.body.append(currencyBody(profile.baseCurrency, currencies, (code) => currency.setSummary(code)))
      benchmark.body.append(benchmarkSection(profile, { marketData: context.capabilities.marketData, onSaved: (saved, list) => benchmark.setSummary(benchmarkSummary(saved, list)) }))
      market.body.append(marketDataSection((status) => market.setSummary(marketSummary(status))))
      adviser.body.append(adviserSection(profile, { available: context.capabilities.adviser, onSaved: (saved) => adviser.setSummary(adviserSummary(saved, context.capabilities.adviser)) }))
      privacy.body.append(privacyBody())
      appearance.body.append(appearanceBody((preference) => appearance.setSummary(appearanceSummary(preference))))
      keys.body.append(apiKeysSection((count) => keys.setSummary(count ? `${count} key${count === 1 ? '' : 's'}` : 'No keys yet')))
      backup.body.append(backupSection())
      about.body.append(aboutBody((version) => about.setSummary(`Version ${version}`)))
      // On a phone the tab bar has no Accounts: they are managed here.
      const accounts = disclosure('accounts', 'Accounts', 'Loading...', { open: context.query.get('section') === 'accounts' })
      accounts.body.append(accountsSection(profile.baseCurrency, (count) => accounts.setSummary(accountsSummary(count))))
      body.replaceChildren(el('div', { class: 'disclosure-list' },
        accounts.element,
        currency.element, benchmark.element, market.element, adviser.element, privacy.element, appearance.element, keys.element, backup.element, about.element))
    }, (error) => body.replaceChildren(pageError(errorText(error), load)))
  }
  load()
}
