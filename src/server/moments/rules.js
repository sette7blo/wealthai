// What is worth telling the owner now, from figures Wealthai already has: a
// company reported, a limit of theirs was crossed, a price is well
// below their value, a holding has no reason, a value is old. No AI, no prediction, no
// daily moves. instruction.md 9.21. Pure.
const REPORTED_DAYS = 30
// A year's report is out within six months of its end, so figures whose last
// year ended longer ago than this miss one.
const FIGURES_DAYS = 548
// A dismissed crossing can be told again only after the figure went back this
// far past the limit, so one that hovers around it is told once.
const BACK = 0.02
const FUNDS = new Set(['etf', 'fund'])

const below = (figure, limit) => ({ crossed: figure !== null && figure < limit, back: figure !== null && figure >= limit * (1 + BACK) })
const above = (figure, limit) => ({ crossed: figure !== null && figure > limit, back: figure !== null && figure <= limit * (1 - BACK) })

// Every limit and value that can be crossed, whether it is now or not.
// assets: { id, symbol, name, kind, currency, held, watched, weight, price,
// value, review, thesis, reports, mer, figuresTo }; limits: Map id -> { priceBelow,
// priceAbove, shareAbove }; largestShare: for any holding but a fund, unless
// it has its own; marginWanted: how far below their value the owner wants a
// price, as in the checklist.
export function crossings({ assets, limits, largestShare = null, marginWanted = 0 }) {
  return assets.flatMap((asset) => {
    const { id, price, value, weight, held } = asset
    const own = limits.get(id) ?? {}
    const share = own.shareAbove ?? (FUNDS.has(asset.kind) ? null : largestShare)
    const found = []
    const add = (kind, limit, state, more = {}) => found.push({ kind, key: `${kind}:${id}:${limit}`, asset, figures: { limit, ...more }, ...state })
    if (own.priceBelow) add('priceBelow', own.priceBelow, below(price, own.priceBelow), { price })
    if (own.priceAbove) add('priceAbove', own.priceAbove, above(price, own.priceAbove), { price })
    if (share) add('share', share, above(held ? weight : 0, share), { weight })
    if (value > 0 && (held || asset.watched)) {
      const wanted = Math.round(value * (1 - marginWanted) * 1e6) / 1e6
      const state = below(price, wanted)
      // An old value is to be checked first, not acted on.
      add('belowValue', wanted, { ...state, crossed: state.crossed && !asset.review }, { price, value, margin: marginWanted, below: price === null ? null : 1 - price / value })
    }
    return found
  })
}

const daysBetween = (from, to) => (Date.parse(to) - Date.parse(from)) / 86_400_000

// What is missing on a holding, each only where it applies: a coin has no
// fee, a fund no value per share or business figures of its own.
// mer: percent a year, or null; figuresTo: its last fiscal year's end, or null.
export function gaps(asset, today) {
  if (!asset.held) return []
  const stock = asset.kind === 'stock'
  const missing = []
  const add = (kind, detail, figures = {}) => missing.push({ kind, key: `${kind}:${asset.id}${detail ? `:${detail}` : ''}`, asset, figures })
  if (!asset.thesis?.trim()) add('reason')
  if (stock && !(asset.value > 0)) add('value')
  if (FUNDS.has(asset.kind) && asset.mer === null) add('fee')
  if (stock && (!asset.figuresTo || daysBetween(asset.figuresTo, today) > FIGURES_DAYS)) add('figures', asset.figuresTo ?? 'none', { to: asset.figuresTo })
  return missing
}

// The rest: true until the owner sees to it or dismisses it.
export function occasions({ assets, today }) {
  const followed = assets.filter((asset) => asset.held || asset.watched)
  return [
    ...followed.flatMap((asset) => {
      // From the day after: results often come after the market closes.
      const date = asset.reports.filter((day) => day < today && daysBetween(day, today) <= REPORTED_DAYS).sort().at(-1)
      return date ? [{ kind: 'reported', key: `reported:${asset.id}:${date}`, asset, figures: { date, valueBefore: asset.review?.reason === 'results' } }] : []
    }),
    ...assets.flatMap((asset) => gaps(asset, today)),
    ...followed.filter((asset) => asset.review?.reason === 'age').map((asset) => ({ kind: 'valueAge', key: `valueAge:${asset.id}:${asset.review.valuedOn}`, asset, figures: { valuedOn: asset.review.valuedOn } }))
  ]
}

const ORDER = ['priceBelow', 'priceAbove', 'share', 'reported', 'belowValue', 'reason', 'value', 'valueAge', 'fee', 'figures']
// One card for all of a kind, whatever their number: loose ends, and prices
// below the owner's values, which a fall in the market brings all at once.
const TOGETHER = new Set(['belowValue', 'reason', 'value', 'valueAge', 'fee', 'figures'])

// What is not dismissed, as cards, what the owner asked to be told first.
export function cards(found, dismissed) {
  const open = found.filter((entry) => !dismissed.has(entry.key))
  const name = ({ asset: { id, symbol, name: full, currency }, figures }) => ({ id, symbol, name: full, currency, ...(figures.below === undefined ? {} : { below: figures.below }) })
  return ORDER.flatMap((kind) => {
    const same = open.filter((entry) => entry.kind === kind).sort((a, b) => (b.figures.below ?? 0) - (a.figures.below ?? 0))
    if (!same.length) return []
    if (TOGETHER.has(kind)) return [{ kind, keys: same.map((entry) => entry.key), assets: same.map(name), figures: same.length === 1 ? same[0].figures : kind === 'belowValue' ? { margin: same[0].figures.margin } : {} }]
    return same.map((entry) => ({ kind, keys: [entry.key], assets: [name(entry)], figures: entry.figures }))
  })
}
