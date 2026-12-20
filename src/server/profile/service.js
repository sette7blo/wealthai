// The owner's preferences: the base currency every total is shown in, the
// benchmark asset the portfolio is compared with, the long view, the margin
// of safety the checklist wants, and whether Omaha is on and may send amounts. Privacy mode is per device and lives
// in the browser.
import { createSettingsRepository } from '../db/repositories/settings.js'
import { currencyCode, id } from '../shared/fields.js'
import { httpError } from '../shared/http.js'

const KEYS = { baseCurrency: 'profile.baseCurrency', benchmark: 'profile.benchmarkAssetId', longView: 'profile.longView', adviser: 'profile.adviser', adviserAmounts: 'profile.adviserAmounts', marginWanted: 'profile.marginWanted' }
const DEFAULT_CURRENCY = 'EUR'
// The discount below the owner's value the price test wants: a quarter by
// default, up to nine tenths. instruction.md 9.11.
const MARGIN_WANTED = 0.25
const MARGIN_MAX = 0.9

// assetExists(id): whether an asset can be the benchmark.
export function createProfileService(db, { assetExists = () => true, onBenchmarkChanged = () => {} } = {}) {
  const settings = createSettingsRepository(db)

  function getProfile() {
    const values = settings.getMany(Object.values(KEYS))
    const benchmark = values[KEYS.benchmark] ?? null
    return {
      baseCurrency: values[KEYS.baseCurrency] ?? DEFAULT_CURRENCY,
      benchmarkAssetId: benchmark !== null && assetExists(Number(benchmark)) ? Number(benchmark) : null,
      // The long view unless the owner chose the chart and today's change first.
      longView: values[KEYS.longView] !== false,
      adviser: values[KEYS.adviser] === true,
      adviserAmounts: values[KEYS.adviserAmounts] === true,
      marginWanted: Number.isFinite(values[KEYS.marginWanted]) ? values[KEYS.marginWanted] : MARGIN_WANTED
    }
  }

  function updateProfile(input = {}) {
    const changes = []
    if (input.baseCurrency !== undefined) changes.push([KEYS.baseCurrency, currencyCode(input.baseCurrency, 'baseCurrency')])
    if (input.benchmarkAssetId !== undefined) {
      const assetId = input.benchmarkAssetId === null ? null : id(input.benchmarkAssetId, 'benchmarkAssetId')
      if (assetId !== null && !assetExists(assetId)) throw httpError('benchmarkAssetId does not name an asset', 400)
      changes.push([KEYS.benchmark, assetId])
    }
    for (const name of ['longView', 'adviser', 'adviserAmounts']) {
      if (input[name] === undefined) continue
      if (typeof input[name] !== 'boolean') throw httpError(`${name} must be true or false`, 400)
      changes.push([KEYS[name], input[name]])
    }
    if (input.marginWanted !== undefined) {
      const wanted = input.marginWanted
      if (typeof wanted !== 'number' || !Number.isFinite(wanted) || wanted < 0 || wanted > MARGIN_MAX) throw httpError(`marginWanted must be a number from 0 to ${MARGIN_MAX}`, 400)
      changes.push([KEYS.marginWanted, Math.round(wanted * 1000) / 1000])
    }
    if (changes.length) settings.setMany(changes)
    if (input.benchmarkAssetId) onBenchmarkChanged(Number(input.benchmarkAssetId))
    return getProfile()
  }

  return { getProfile, updateProfile }
}
