// The results table as CSV: one row per period and a total, plain numbers
// in the reporting currency. Pure, so it is tested without a browser.
import type { PeriodFigures, Periods } from '../shared/wealth-api.js'

const COLUMNS: Array<[keyof PeriodFigures, string]> = [
  ['realized', 'Realized'], ['dividendsGross', 'Dividends gross'], ['withheld', 'Withheld'], ['dividends', 'Dividends net'],
  ['income', 'Interest and rewards'], ['tradingFees', 'Trading fees'], ['accountFees', 'Account fees']
]

const cell = (value: string): string => (/[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value)

export function periodsCsv(data: Periods): string {
  const header = ['Period', ...COLUMNS.map(([, label]) => `${label} (${data.currency})`)]
  const line = (figures: PeriodFigures, label: string): string[] => [label, ...COLUMNS.map(([key]) => Number(figures[key]).toFixed(2))]
  const rows = [header, ...data.periods.map((period) => line(period, period.period)), line(data.totals, 'Total')]
  return `${rows.map((row) => row.map(cell).join(',')).join('\n')}\n`
}
