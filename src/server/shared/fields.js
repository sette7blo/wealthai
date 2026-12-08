// Checks for request fields, shared by every feature. Each returns the clean
// value or throws a 400 that names the field.
import { httpError } from './http.js'

const DATE = /^\d{4}-\d{2}-\d{2}$/

export function text(value, label, { max = 200, required = false } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) throw httpError(`${label} is required`, 400)
    return null
  }
  if (typeof value !== 'string') throw httpError(`${label} must be text`, 400)
  const clean = value.trim()
  if (!clean && required) throw httpError(`${label} is required`, 400)
  if (clean.length > max) throw httpError(`${label} must be at most ${max} characters`, 400)
  return clean || null
}

export function oneOf(value, label, allowed) {
  if (!allowed.includes(value)) throw httpError(`${label} must be one of: ${allowed.join(', ')}`, 400)
  return value
}

export function currencyCode(value, label = 'currency') {
  const code = typeof value === 'string' ? value.trim().toUpperCase() : ''
  if (!/^[A-Z]{3}$/.test(code)) throw httpError(`${label} must be a three-letter currency code such as EUR`, 400)
  return code
}

export function isoDate(value, label = 'date') {
  if (typeof value !== 'string' || !DATE.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`)) || new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value) {
    throw httpError(`${label} must be a date (YYYY-MM-DD)`, 400)
  }
  return value
}

export function amount(value, label, { required = false } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) throw httpError(`${label} is required`, 400)
    return 0
  }
  const number = Number(value)
  if (!Number.isFinite(number) || number < 0) throw httpError(`${label} must be a number of at least 0`, 400)
  return number
}

export function id(value, label) {
  const number = Number(value)
  if (!Number.isInteger(number) || number <= 0) throw httpError(`${label} must be an id`, 400)
  return number
}
