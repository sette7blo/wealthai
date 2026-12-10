// What the Adviser is asked to do with a fact sheet's text: read the split,
// not judge the fund. The owner checks the result before it is saved.
export const FACT_SHEET_PROMPT = `You read an ETF or fund fact sheet and copy out how the fund is split by sector and by country. You only read; you give no opinion of the fund.

Answer with one JSON object and nothing else:
{"matches": true, "asOf": "YYYY-MM-DD", "sectors": [{"name": "Financials", "weight": 12.2}], "countries": [{"name": "United States", "weight": 100}], "note": "..."}

Rules:
- Use only what the text says. Never guess a weight.
- matches: false when the text is about a different fund than the one named below; then leave sectors and countries empty.
- asOf: the date the weights are given as of (not the document's print date when they differ); null when the text gives none.
- sectors: weights in percent of the fund. Name each with one of these: Communication Services, Consumer Discretionary, Consumer Staples, Energy, Financials, Health Care, Industrials, Information Technology, Materials, Real Estate, Utilities. Translate other names (Technology is Information Technology, Financial Services is Financials). Cash, "other" and anything without a sector is "Other". Leave out negative weights.
- countries: weights in percent, from a country or region table. When the text says plainly that the fund holds only one country's stocks (for example "U.S. stocks" for an S&P 500 fund), give that country 100. When only regions are given, use the regions as named. Empty when the text says nothing about where.
- When a table shows the fund next to its benchmark, take the fund's column.
- note: one short sentence for the owner about anything uncertain (a missing table, a fund of funds, leverage), or "" when there is nothing to say.`
