// The benchmark the portfolio is compared with: the S&P 500 in one tap, or
// another asset from the picker. instruction.md 10.6.
import { openAssetPicker } from '../assets/asset-picker.js'
import { errorText } from '../assets/asset-sheets.js'
import { PRICE_ONLY_INDEXES, SP500_TOTAL_RETURN, benchmarkName } from '../shared/benchmark-name.js'
import { el } from '../shared/dom.js'
import { createAsset, listAssets, updateProfile, type Asset, type Profile, type ProfileChanges } from '../shared/wealth-api.js'

export function benchmarkSummary(profile: Profile, assets: Asset[]): string {
  const asset = assets.find((entry) => entry.id === profile.benchmarkAssetId)
  return asset ? `Compared with ${benchmarkName(asset)}` : 'No benchmark'
}

export function benchmarkSection(profile: Profile, options: { marketData: boolean, onSaved: (profile: Profile, assets: Asset[]) => void }): HTMLElement {
  const holder = el('div', { class: 'settings-fields' })
  const status = el('span', { class: 'settings-status', role: 'status' })
  let current = profile

  const save = async (changes: ProfileChanges): Promise<void> => {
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
    const chosen = assets.find((asset) => asset.id === current.benchmarkAssetId) ?? null
    const onSp500 = chosen?.providerId === SP500_TOTAL_RETURN
    const sp500 = el('button', { type: 'button', class: 'button button--small button--primary', text: 'Use the S&P 500', disabled: !options.marketData })
    sp500.addEventListener('click', () => { void chooseSp500(assets) })
    // Your own assets come first in the picker, so a fund you hold is one tap.
    const change = el('button', { type: 'button', class: 'button button--small', text: chosen ? 'Change' : 'Choose another', disabled: !options.marketData })
    change.addEventListener('click', () => openAssetPicker({ marketData: options.marketData, baseCurrency: current.baseCurrency, onPick: (asset) => { void save({ benchmarkAssetId: asset.id }) } }))
    const remove = el('button', { type: 'button', class: 'link-button', text: 'No benchmark' })
    remove.addEventListener('click', () => { void save({ benchmarkAssetId: null }) })
    holder.replaceChildren(
      el('div', { class: 'settings-current' },
        el('span', { class: 'field-label', text: 'Compared with' }),
        el('strong', { text: !chosen ? 'Nothing yet' : onSp500 ? 'S&P 500, dividends reinvested' : `${chosen.symbol} · ${chosen.name}` }),
        status),
      el('div', { class: 'row' }, onSp500 ? '' : sp500, change, chosen ? remove : ''),
      chosen && PRICE_ONLY_INDEXES.has(chosen.symbol)
        ? el('p', { class: 'message message--warning', text: `${chosen.symbol} is the price index: it leaves the companies' dividends out, so it trails the market by about one to two points a year. Use the S&P 500 (dividends reinvested) to compare fairly.` })
        : '',
      el('p', { class: 'field-hint', text: 'The S&P 500 with its dividends reinvested is the yardstick Berkshire\'s letters use, converted to your currency each day. A fund you could buy instead, such as VOO or VFV, works too.' }))
  }
  listAssets().then(draw, (error) => holder.replaceChildren(el('p', { class: 'field-error', text: errorText(error) })))
  return holder
}
