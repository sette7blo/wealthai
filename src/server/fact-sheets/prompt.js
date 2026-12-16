// What the Adviser is asked to do with a fact sheet's text: read the split
// and the largest holdings, not judge the fund. The owner checks the result before it is saved.
export const FACT_SHEET_PROMPT = `You read an ETF or fund fact sheet, or an issuer's holdings spreadsheet (one row a line, cells split by |), and copy out how the fund is split by sector and by country, and its largest holdings. You only read; you give no opinion of the fund.

Answer with one JSON object and nothing else:
{"matches": true, "asOf": "YYYY-MM-DD", "mer": 0.09, "sectors": [{"name": "Financials", "weight": 12.2}], "countries": [{"name": "United States", "weight": 100}], "holdings": [{"name": "Apple Inc.", "symbol": "AAPL", "weight": 7.7}], "note": "..."}

Rules:
- Use only what the text says. Never guess a weight.
- matches: false when the text is about a different fund than the one named below; then leave sectors, countries and holdings empty.
- asOf: the date the weights are given as of (not the document's print date when they differ); null when the text gives none.
- sectors: weights in percent of the fund. When there is no sector table but each holding has a sector, add up the holdings' weights by sector. Name each with one of these: Communication Services, Consumer Discretionary, Consumer Staples, Energy, Financials, Health Care, Industrials, Information Technology, Materials, Real Estate, Utilities. Translate other names (Technology is Information Technology, Financial Services is Financials). Cash, "other" and anything without a sector is "Other". Leave out negative weights.
- countries: weights in percent, from a country or region table. When the text says plainly that the fund holds only one country's stocks (for example "U.S. stocks" for an S&P 500 fund), give that country 100. When only regions are given, use the regions as named. Empty when the text says nothing about where, and when the only country given for holdings that are single-stock funds is where those funds are listed.
- holdings: the fund's largest holdings from its holdings table (often "Top 10"), in the table's order, at most 25, weights in percent of the fund. Name each by its company. A holding that is itself a fund built on one company (a single-stock or covered-call fund, such as "Harvest Amazon Enhanced High Income Shares ETF") is named by that company ("Amazon"). Any other fund is named as written. symbol: the ticker only when the text gives it next to the holding, else null; a single-stock fund's own ticker is not its company's, so it gets null. Leave out cash, currency forwards and negative weights. Empty when the text has no holdings table.
- When a table shows the fund next to its benchmark, take the fund's column.
- mer: the fund's management expense ratio (MER) in percent a year, as the text prints it (0.09 for 0.09%). Not the management fee alone and not the trading expense ratio; null when the text gives no MER.
- note: one short sentence for the owner about anything uncertain (a missing table, a fund of funds, leverage, holdings that are funds), or "" when there is nothing to say.`
