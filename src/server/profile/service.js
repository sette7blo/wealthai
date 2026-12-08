// The owner's preferences. Only the base currency for now: every total is
// shown in it. Privacy mode is per device and lives in the browser.
import { createSettingsRepository } from '../db/repositories/settings.js'
import { currencyCode } from '../shared/fields.js'

const KEY = 'profile.baseCurrency'
const DEFAULT_CURRENCY = 'EUR'

export function createProfileService(db) {
  const settings = createSettingsRepository(db)

  function getProfile() {
    return { baseCurrency: settings.getMany([KEY])[KEY] ?? DEFAULT_CURRENCY }
  }

  function updateProfile(input = {}) {
    if (input.baseCurrency !== undefined) settings.setMany([[KEY, currencyCode(input.baseCurrency, 'baseCurrency')]])
    return getProfile()
  }

  return { getProfile, updateProfile }
}
