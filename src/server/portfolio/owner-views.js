// The owner's view and look-through earnings, over the portfolio's holdings
// and the company figures from market data. instruction.md 9.10.
import { httpError } from '../shared/http.js'
import { businessYears, currentFigures, marginOfSafety } from './owner.js'

export function createOwnerViews({ compute, assetRows, toAsset, quotes, fxTable, companyFigures }) {
  // A held stock's per-share figures, at today's price in the figures'
  // currency, and the owner's share of its earnings. instruction.md 9.10.
  function shareOfEarnings(holding, figures, fx, currency) {
    const price = holding.price === null ? null : fx.convert(holding.price, holding.asset.currency, figures.currency)
    const now = currentFigures(figures, price)
    const earnings = now.eps === null ? null : holding.quantity * now.eps
    return { now, price, earnings, earningsBase: earnings === null ? null : fx.convert(earnings, figures.currency, currency) }
  }

  function ownerView(assetId) {
    const asset = assetRows().map(toAsset).find((row) => row.id === assetId)
    if (!asset) throw httpError('Asset not found', 404)
    const result = compute()
    const figures = companyFigures().get(assetId) ?? null
    const holding = result.holdings.find((entry) => entry.asset.id === assetId) ?? null
    const price = holding?.price ?? quotes().get(assetId)?.price ?? null
    const fx = fxTable()
    const share = figures ? shareOfEarnings(holding ?? { asset, quantity: 0, price }, figures, fx, result.currency) : null
    return {
      currency: result.currency,
      asset,
      price,
      figures: figures && {
        source: figures.source,
        currency: figures.currency,
        price: share.price,
        years: businessYears(figures.years),
        current: share.now
      },
      valueEstimate: asset.valueEstimate,
      valueEstimateDate: asset.valueEstimateDate,
      marginOfSafety: marginOfSafety(asset.valueEstimate, price),
      thesis: asset.thesis,
      lookThrough: holding && share ? { units: holding.quantity, earnings: share.earnings, earningsBase: share.earningsBase } : null
    }
  }

  // The owner's share of the earnings of the stocks held, paid out or not.
  function lookThrough({ accountId = null } = {}) {
    const result = compute({ accountId })
    const all = companyFigures()
    const fx = fxTable()
    const rows = []
    let stockValue = 0
    let coveredValue = 0
    for (const holding of result.holdings) {
      if (holding.asset.kind !== 'stock') continue
      stockValue += holding.valueBase ?? 0
      const figures = all.get(holding.asset.id)
      if (!figures) continue
      const share = shareOfEarnings(holding, figures, fx, result.currency)
      if (share.earningsBase === null) continue
      coveredValue += holding.valueBase ?? 0
      rows.push({ assetId: holding.asset.id, symbol: holding.asset.symbol, eps: share.now.eps, currency: figures.currency, earnings: share.earnings, earningsBase: share.earningsBase })
    }
    rows.sort((a, b) => b.earningsBase - a.earningsBase)
    return {
      currency: result.currency,
      earningsBase: rows.reduce((sum, row) => sum + row.earningsBase, 0),
      // The share of the stocks' value whose earnings are known.
      covered: stockValue > 0 ? coveredValue / stockValue : null,
      holdings: rows
    }
  }

  return { ownerView, lookThrough }
}
