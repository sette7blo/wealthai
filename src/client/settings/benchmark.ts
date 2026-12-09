// The benchmark the portfolio is compared with, and the long view.
// instruction.md 10.6.
import { openAssetPicker } from '../assets/asset-picker.js'
import { errorText, select } from '../assets/asset-sheets.js'
import { el } from '../shared/dom.js'
import { choiceGroup } from '../shared/sheet.js'
import { listAssets, updateProfile, type Asset, type Profile } from '../shared/wealth-api.js'

export function benchmarkSummary(profile: Profile, assets: Asset[]): string {
  const asset = assets.find((entry) => entry.id === profile.benchmarkAssetId)
  return `${asset ? `Compared with ${asset.symbol}` : 'No benchmark'}${profile.longView ? ' · long view' : ''}`
}

export function benchmarkSection(profile: Profile, options: { marketData: boolean, onSaved: (profile: Profile, assets: Asset[]) => void }): HTMLElement {
  const holder = el('div', { class: 'settings-fields' })
  const status = el('span', { class: 'settings-status', role: 'status' })
  let current = profile

  const save = async (changes: Partial<Profile>): Promise<void> => {
    status.textContent = 'Saving...'
    try {
      current = await updateProfile(changes)
      status.textContent = 'Saved'
      const assets = await listAssets()
      options.onSaved(current, assets)
      draw(assets)
    } catch (error) {
      status.textContent = errorText(error)
    }
  }

  const draw = (assets: Asset[]): void => {
    const priced = assets.filter((asset) => asset.provider !== 'manual')
    const control = select([['', 'None'], ...priced.map((asset): [string, string] => [String(asset.id), `${asset.symbol} · ${asset.name}`])], current.benchmarkAssetId ? String(current.benchmarkAssetId) : '')
    control.addEventListener('change', () => { void save({ benchmarkAssetId: control.value ? Number(control.value) : null }) })
    const find = el('button', { type: 'button', class: 'button button--small', text: 'Find another', disabled: !options.marketData })
    find.addEventListener('click', () => openAssetPicker({ marketData: options.marketData, baseCurrency: current.baseCurrency, onPick: (asset) => { void save({ benchmarkAssetId: asset.id }) } }))
    holder.replaceChildren(
      el('label', { class: 'field' }, el('span', { class: 'field-label', text: 'Benchmark' }), control, status),
      el('div', { class: 'row' }, find),
      el('p', { class: 'field-hint', text: 'Any priced asset, held or not; it is priced back to your first trade. An S&P 500 fund (VOO, or ZSP and XUS in Canadian dollars) is the usual yardstick. The value chart shows the same money in it, and Year by year compares each year with it, dividends reinvested.' }),
      choiceGroup('Overview', [['off', 'Today first'], ['on', 'Long view']], current.longView ? 'on' : 'off', (value) => { void save({ longView: value === 'on' }) }),
      el('p', { class: 'field-hint', text: 'The long view opens the Overview on the years and the value since the start, and leaves out the day\'s change.' }))
  }
  listAssets().then(draw, (error) => holder.replaceChildren(el('p', { class: 'field-error', text: errorText(error) })))
  return holder
}
