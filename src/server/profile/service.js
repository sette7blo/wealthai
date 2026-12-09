// The owner's preferences: the base currency every total is shown in, the
// benchmark asset the portfolio is compared with, and the long view. Privacy
// mode is per device and lives in the browser.
import { createSettingsRepository } from '../db/repositories/settings.js'
import { currencyCode, id } from '../shared/fields.js'
import { httpError } from '../shared/http.js'

const KEYS = { baseCurrency: 'profile.baseCurrency', benchmark: 'profile.benchmarkAssetId', longView: 'profile.longView' }
const DEFAULT_CURRENCY = 'EUR'

// assetExists(id): whether an asset can be the benchmark.
export function createProfileService(db, { assetExists = () => true, onBenchmarkChanged = () => {} } = {}) {
  const settings = createSettingsRepository(db)

  function getProfile() {
    const values = settings.getMany(Object.values(KEYS))
    const benchmark = values[KEYS.benchmark] ?? null
    return {
      baseCurrency: values[KEYS.baseCurrency] ?? DEFAULT_CURRENCY,
      benchmarkAssetId: benchmark !== null && assetExists(Number(benchmark)) ? Number(benchmark) : null,
      longView: values[KEYS.longView] === true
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
    if (input.longView !== undefined) {
      if (typeof input.longView !== 'boolean') throw httpError('longView must be true or false', 400)
      changes.push([KEYS.longView, input.longView])
    }
    if (changes.length) settings.setMany(changes)
    if (input.benchmarkAssetId) onBenchmarkChanged(Number(input.benchmarkAssetId))
    return getProfile()
  }

  return { getProfile, updateProfile }
}
