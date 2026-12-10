// The benchmark the portfolio is compared with, and the long view.
// instruction.md 10.6.
import { openAssetPicker } from '../assets/asset-picker.js'
import { errorText, select } from '../assets/asset-sheets.js'
import { PRICE_ONLY_INDEXES, SP500_TOTAL_RETURN, benchmarkName } from '../shared/benchmark-name.js'
import { el } from '../shared/dom.js'
import { choiceGroup } from '../shared/sheet.js'
import { createAsset, listAssets, updateProfile, type Asset, type Profile } from '../shared/wealth-api.js'

export function benchmarkSummary(profile: Profile, assets: Asset[]): string {
  const asset = assets.find((entry) => entry.id === profile.benchmarkAssetId)
  return `${asset ? `Compared with ${benchmarkName(asset)}` : 'No benchmark'}${profile.longView ? ' · long view' : ''}`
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

  // The S&P 500 with dividends: the asset when it is there, else added first.
  const chooseSp500 = async (assets: Asset[]): Promise<void> => {
    const known = assets.find((asset) => asset.provider === 'yahoo' && asset.providerId === SP500_TOTAL_RETURN)
    if (known) return save({ benchmarkAssetId: known.id })
    status.textContent = 'Adding the S&P 500...'
    try {
      const added = await createAsset({ provider: 'yahoo', providerId: SP500_TOTAL_RETURN })
      await save({ benchmarkAssetId: added.id })
    } catch (error) {
      status.textContent = errorText(error)
    }
  }

  const draw = (assets: Asset[]): void => {
    const priced = assets.filter((asset) => asset.provider !== 'manual')
    const chosen = assets.find((asset) => asset.id === current.benchmarkAssetId) ?? null
    const onSp500 = chosen?.providerId === SP500_TOTAL_RETURN
    const sp500 = el('button', { type: 'button', class: `button button--small${onSp500 ? '' : ' button--primary'}`, text: onSp500 ? 'S&P 500 chosen' : 'Use the S&P 500 (dividends reinvested)', disabled: onSp500 || !options.marketData })
    sp500.addEventListener('click', () => { void chooseSp500(assets) })
    const control = select([['', 'None'], ...priced.map((asset): [string, string] => [String(asset.id), `${asset.symbol} · ${asset.name}`])], current.benchmarkAssetId ? String(current.benchmarkAssetId) : '')
    control.addEventListener('change', () => { void save({ benchmarkAssetId: control.value ? Number(control.value) : null }) })
    const find = el('button', { type: 'button', class: 'button button--small', text: 'Find another', disabled: !options.marketData })
    find.addEventListener('click', () => openAssetPicker({ marketData: options.marketData, baseCurrency: current.baseCurrency, onPick: (asset) => { void save({ benchmarkAssetId: asset.id }) } }))
    holder.replaceChildren(
      el('label', { class: 'field' }, el('span', { class: 'field-label', text: 'Benchmark' }), control, status),
      el('div', { class: 'row' }, sp500, find),
      chosen && PRICE_ONLY_INDEXES.has(chosen.symbol)
        ? el('p', { class: 'message message--warning', text: `${chosen.symbol} is the price index: it leaves the companies' dividends out, so it trails the market by about one to two points a year. Use the S&P 500 (dividends reinvested) to compare fairly.` })
        : '',
      el('p', { class: 'field-hint', text: 'The S&P 500 with its dividends reinvested is the yardstick Berkshire\'s letters use; it is converted to your currency each day. A fund you could buy instead (VOO, or ZSP and VFV in Canadian dollars) also works: it is any priced asset, held or not. The value chart shows the same money in it, and Year by year compares each year with it.' }),
      choiceGroup('Overview', [['off', 'Today first'], ['on', 'Long view']], current.longView ? 'on' : 'off', (value) => { void save({ longView: value === 'on' }) }),
      el('p', { class: 'field-hint', text: 'The long view opens the Overview on the years and the value since the start, and leaves out the day\'s change.' }))
  }
  listAssets().then(draw, (error) => holder.replaceChildren(el('p', { class: 'field-error', text: errorText(error) })))
  return holder
}
