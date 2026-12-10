// The S&P 500 with its dividends reinvested, Berkshire's yardstick, as Yahoo
// publishes it, and how a benchmark is named on screen. instruction.md 9.9.
export const SP500_TOTAL_RETURN = '^SP500TR'

// Price indexes leave dividends out, so they understate the market's return.
export const PRICE_ONLY_INDEXES = new Set(['^GSPC', '^SPX'])

export const benchmarkName = (asset: { symbol: string }): string => (asset.symbol === SP500_TOTAL_RETURN ? 'S&P 500' : asset.symbol)
