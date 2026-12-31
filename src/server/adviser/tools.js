// Omaha's tools: each reads through the portfolio's own services and
// answers with a view from views.js. The readers passed in are read
// functions only (app.js); the one tool that writes, propose_note, is run by
// the service and only proposes: the owner accepts or dismisses it. The
// service also runs search_web, which asks the web and keeps what it finds.
import * as views from './views.js'

const account = { type: 'string', description: 'An account name, to look at one account; leave out for the whole portfolio.' }
const symbol = { type: 'string', description: 'The asset symbol as Wealthai lists it, for example MFC.TO, AAPL or BTC.' }

const tool = (name, description, properties = {}, required = []) => ({
  type: 'function',
  function: { name, description, parameters: { type: 'object', properties, required, additionalProperties: false } }
})

export const TOOLS = [
  tool('portfolio', 'Holdings with their weights, returns since bought, prices, the owner\'s notes and what is missing on each; allocation by kind, currency, country, sector and account; what is owned with funds seen through their listed top holdings (each company once, direct and through funds); cash share; fees and income against the money put in; warnings about missing prices or rates.', { account }),
  tool('accounts', 'The accounts, their kind, currency, cost method and share of the whole.'),
  tool('performance', 'Time- and money-weighted return over a range, the benchmark\'s return, each calendar year against the benchmark, and the growth of 100 month by month.', { account, range: { type: 'string', enum: ['1m', 'ytd', '1y', '5y', 'max'], description: 'Defaults to max.' } }),
  tool('results', 'Each year\'s realized results, dividends, tax withheld, interest and fees.', { account }),
  tool('business', 'One company\'s figures for its last fiscal years (reportYears names the ones the owner read from the company\'s own report, not yet in the market data; revenue, earnings, return on equity and on invested capital, gross and net margins, debt and interest cover, owner earnings estimated as income before one-time items plus depreciation, less the capital spending needed to maintain the business, plus or minus the change in working capital, buybacks, dividends paid, shares at the year\'s end), the return on retained earnings and the highest and lowest gross and net margins over those years, its price, the owner\'s value per share and margin of safety, why that value needs checking (valueReview: results or a fiscal year since, or more than a year old; null when it does not) and the values they set before with each day\'s price (valueHistory), the checklist\'s two stages (the business, then its price) with each test\'s figure, the 10-year Treasury yield and the margin of safety the owner wants, the written reason for owning it, and the owner\'s position in it. For an ETF or fund, fundCheck instead of figures: its fee a year in percent (null when not known), what it paid over from to to as a share of its first price beside its price change (undone: the part of what it paid that the price fall took back), and its yearly return with payouts reinvested against the benchmark\'s over the same days.', { symbol }, ['symbol']),
  tool('compare', 'Two to four companies side by side over the fiscal years all of them have (years; matched by the calendar year each mostly covers): average and lowest returns on equity and invested capital and margins, growth a year in revenue and in earnings, return on retained earnings, debt in the latest shared year, price against earnings, the owner\'s value and margin of safety, and each checklist. For why one rather than another, use this instead of reading each with business; then read business only for what is still missing. withoutFigures names those with none.', { symbols: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 4, description: 'Symbols as Wealthai lists them, for example ["AAPL", "MFC.TO"].' } }, ['symbols']),
  tool('look_through', 'The owner\'s share of the held companies\' earnings: earnings yield, the part kept, value-weighted return on equity and debt to equity, per company.', { account }),
  tool('income', 'Dividend yield and yield on cost per holding, how often each pays, share of the coming year\'s income, and the coming ex-dates, payments and results dates.', { account }),
  tool('watchlist', 'Businesses the owner watches, sorted by how far through the checklist\'s two stages each gets (the business, then its price), then by earnings yield: price, their own value when set and why it needs checking (valueReview), earnings yield, return on equity, P/E, dividend yield, next results, and each test with its result and figure.'),
  tool('transactions', 'Trades and cash moves, newest first, with trades per year and each trade\'s fee rate.', { account, symbol }),
  tool('assets', 'Every asset Wealthai knows, held or watched, with kind, country and sector.'),
  tool('findings', 'What earlier web searches found about one company, newest first: each fact with its source, the source\'s date, the day checked and its age in days.', { symbol }, ['symbol']),
  tool('report_text', 'What a company said in the reports the owner kept (keptReports in its business answer lists them): the passages that best match, at most six, each with its report, fiscal year end, section and page. For what the figures cannot say: strategy, competition, pricing, capital allocation, what spending maintains the business, risks, pensions and claims, mistakes admitted. It matches words, so ask with the words a report would use, one subject at a time; ask several at once in the same turn. No passages means those words are not in it, not that the company never said it: try other words once.', { symbol, query: { type: 'string', description: 'Key words, for example "share repurchases dividend capital allocation" or "maintenance capital expenditures".' }, year: { type: 'integer', description: 'Only reports of the fiscal year that ended in this year; leave out for all.' } }, ['symbol', 'query'])
]

// Looks a fact up on the web (xAI only); run by the service, at most three
// times an answer. What is found about a company is kept with its dates.
export const SEARCH_WEB = tool('search_web', 'Search the web for facts the figures do not hold (recent results, news, financing, management, lawsuits, products), instead of relying on what you remember. Answers findings, each with a source URL, title, the source\'s date (published) and the day checked; findings about a company are kept and come back in its business answer and from the findings tool. Send only the topic and company names, never the owner\'s amounts, positions or profile. At most three searches an answer.', { query: { type: 'string', description: 'What to look up, for example "Transat A.T. refinancing December 2026".' }, symbol }, ['query'])

// Proposes a note for the owner's profile; saved only when they accept it.
export const PROPOSE_NOTE = tool('propose_note', 'Propose one short note for the owner\'s profile, about the owner (a lasting preference, rule, goal or limit of their circle of competence they just stated), not about a company\'s figures. The owner sees it under your answer with Remember and Dismiss; nothing is saved unless they press Remember. At most one per answer, and never one already in their profile.', { text: { type: 'string', description: 'The note in the owner\'s terms, at most 300 characters, for example "Avoids airlines: too capital-hungry."' } }, ['text'])

// Offers the owner's reason for an asset, drafted from their answers; saved
// only when they save it, edited as they like.
export const PROPOSE_REASON = tool('propose_reason', 'Offer the owner a draft of why they own (or would buy) something, made only of what they answered you in this conversation, when they asked for help writing it. They see it under your answer in a box they can edit, with Save and Dismiss; nothing is saved unless they press Save.', { symbol, text: { type: 'string', description: 'The reason in the first person and in their words, at most 2000 characters: a few plain sentences, with no fact, figure or argument they did not give.' } }, ['symbol', 'text'])

function notFound(what) {
  return { error: `${what} is not in Wealthai` }
}

// readers: { summary, accounts, accountRows, history, years, periods,
// assetPosition, ownerView, compare, lookThrough, incomeSummary, incomeCalendar,
// watchlist, transactions, assets, keptReports, searchReports }
export function createTools(readers) {
  const findAccount = (name) => {
    if (!name) return { id: null }
    const match = readers.accountRows().find((row) => row.name.toLowerCase() === String(name).trim().toLowerCase())
    return match ? { id: match.id } : null
  }
  const findAsset = (wanted) => {
    const key = String(wanted ?? '').trim().toUpperCase()
    return readers.assets().find((asset) => asset.symbol.toUpperCase() === key || String(asset.providerId).toUpperCase() === key) ?? null
  }

  const RUN = {
    portfolio: ({ accountId }, options) => views.portfolioView(readers.summary({ accountId }), { ...options, missing: readers.missing() }),
    accounts: (_args, options) => views.accountsView(readers.accounts(), options),
    performance: ({ accountId, args }, options) => {
      const range = ['1m', 'ytd', '1y', '5y', 'max'].includes(args.range) ? args.range : 'max'
      return views.performanceView(readers.history({ accountId, range }), readers.years({ accountId }), options)
    },
    results: ({ accountId }, options) => views.resultsView(readers.periods({ accountId, group: 'year' }), readers.history({ accountId, range: 'max' }), options),
    business: ({ args }, options) => {
      const asset = findAsset(args.symbol)
      if (!asset) return notFound(args.symbol || 'That asset')
      const holding = readers.assetPosition(asset.id).holding
      const trades = readers.transactions({ assetId: asset.id }).filter((t) => ['buy', 'transfer_in', 'reward'].includes(t.type))
      const firstBuy = trades.length ? trades.at(-1).date : null
      return { ...views.ownerView(readers.ownerView(asset.id), holding && holding.quantity > 0 ? holding : null, firstBuy, options), webFindings: views.findingsView(readers.findings(asset.id), readers.today()), newsCheckedOn: readers.newsCheckedOn?.(asset.id) ?? null, keptReports: (readers.keptReports?.(asset.id) ?? []).map(({ title, periodEnd, pages }) => ({ title, fiscalYearEnd: periodEnd, pages })) }
    },
    compare: ({ args }) => {
      const wanted = Array.isArray(args.symbols) ? args.symbols : []
      const assets = wanted.map(findAsset)
      const unknown = wanted.filter((_symbol, i) => !assets[i])
      if (unknown.length) return notFound(unknown.join(', '))
      return views.compareView(readers.compare(assets.map((asset) => asset.id)))
    },
    findings: ({ args }) => {
      const asset = findAsset(args.symbol)
      if (!asset) return notFound(args.symbol || 'That asset')
      return { symbol: asset.symbol, newsCheckedOn: readers.newsCheckedOn?.(asset.id) ?? null, findings: views.findingsView(readers.findings(asset.id), readers.today()) }
    },
    report_text: ({ args }) => {
      const asset = findAsset(args.symbol)
      if (!asset) return notFound(args.symbol || 'That asset')
      const kept = readers.keptReports(asset.id)
      if (!kept.length) return { symbol: asset.symbol, passages: [], note: 'The owner has kept no report of this company; they can on its page, with "Add a report".' }
      const year = Number.isInteger(args.year) ? args.year : null
      return { symbol: asset.symbol, reports: kept.map(({ title, periodEnd }) => ({ title, fiscalYearEnd: periodEnd })), passages: readers.searchReports(asset.id, String(args.query ?? '').slice(0, 300), { year }) }
    },
    look_through: ({ accountId }, options) => views.lookThroughView(readers.lookThrough({ accountId }), options),
    income: ({ accountId }, options) => views.incomeView(readers.incomeSummary({ accountId }), readers.incomeCalendar({ accountId }), options),
    watchlist: () => views.watchlistView(readers.watchlist()),
    transactions: ({ accountId, args }, options) => {
      let assetId = null
      if (args.symbol) {
        const asset = findAsset(args.symbol)
        if (!asset) return notFound(args.symbol)
        assetId = asset.id
      }
      const names = new Map(readers.accountRows().map((row) => [row.id, row.name]))
      const symbols = new Map(readers.assets().map((asset) => [asset.id, asset.symbol]))
      return views.transactionsView(readers.transactions({ accountId, assetId }), { ...options, assetSymbol: (id) => symbols.get(id) ?? null, accountName: (id) => names.get(id) ?? null })
    },
    assets: () => readers.assets().map((asset) => ({ symbol: asset.symbol, name: asset.name, kind: asset.kind, currency: asset.currency, country: asset.country, sector: asset.sector, watched: asset.watched }))
  }

  // One tool call: its JSON answer as text. A bad call answers an error the
  // model can read; it never throws into the conversation.
  function run(name, rawArguments, { amounts }) {
    if (!Object.hasOwn(RUN, name)) return JSON.stringify({ error: `There is no tool called ${name}` })
    let args = {}
    try {
      args = rawArguments ? JSON.parse(rawArguments) : {}
      if (!args || typeof args !== 'object' || Array.isArray(args)) args = {}
    } catch {
      return JSON.stringify({ error: 'The arguments were not JSON' })
    }
    const scope = findAccount(args.account)
    if (!scope) return JSON.stringify(notFound(`The account ${args.account}`))
    try {
      return JSON.stringify(RUN[name]({ accountId: scope.id, args }, { amounts }))
    } catch (error) {
      return JSON.stringify({ error: error.statusCode ? error.message : 'That could not be read' })
    }
  }

  return { definitions: TOOLS, run, findAsset, findAccount }
}
