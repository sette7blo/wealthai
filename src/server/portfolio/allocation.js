// How the value spreads over kinds, currencies, accounts, countries and
// sectors. Pure: holdings in, shares out. instruction.md 9.3.

const KIND_LABELS = { cash: 'Cash', stock: 'Stocks', etf: 'ETFs', crypto: 'Crypto', fund: 'Funds', bond: 'Bonds', commodity: 'Commodities', other: 'Other' }

const CASH_SLICE = { key: 'cash', label: 'Cash' }

function group(entries) {
  const total = entries.reduce((sum, entry) => sum + entry.value, 0)
  const byKey = new Map()
  for (const entry of entries) {
    const current = byKey.get(entry.key) ?? { key: entry.key, label: entry.label, valueBase: 0 }
    current.valueBase += entry.value
    // Not set names the assets that have none, so each can be filled in.
    if (entry.asset) current.assets = [...(current.assets ?? []), entry.asset]
    byKey.set(entry.key, current)
  }
  return [...byKey.values()]
    .map((slice) => ({ ...slice, share: total > 0 ? slice.valueBase / total : 0 }))
    .sort((a, b) => b.valueBase - a.valueBase)
}

// A fund's value over its saved split: each weight's part of the value, and
// what the weights do not cover left "Not set". A split of a little over 100%
// (rounding) is scaled down to 100%.
function spread(value, weights, notSet) {
  const total = weights.reduce((sum, entry) => sum + entry.weight, 0)
  const scale = total > 100 ? 100 / total : 1
  const parts = weights.map((entry) => ({ key: entry.name, label: entry.name, value: value * entry.weight * scale / 100 }))
  const covered = Math.min(total, 100) / 100
  if (covered < 1) parts.push({ ...notSet, value: value * (1 - covered) })
  return parts
}

// holdings: [{ asset, valueBase, accounts: [{ accountId, valueBase }] }];
// accounts: id -> name; breakdowns: asset id -> { sectors, countries }.
export function allocation(holdings, accountNames, breakdowns = new Map()) {
  const valued = holdings.filter((holding) => Number.isFinite(holding.valueBase) && holding.valueBase > 0)
  const by = (pick) => group(valued.map((holding) => ({ ...pick(holding), value: holding.valueBase })))
  // Cash has no country or sector; it is its own slice, not "Not set".
  const split = (field, list) => group(valued.flatMap(({ asset, valueBase }) => {
    if (asset.kind === 'cash') return [{ ...CASH_SLICE, value: valueBase }]
    const weights = breakdowns.get(asset.id)?.[list]
    if (weights?.length) return spread(valueBase, weights, { key: '', label: 'Not set' })
    if (asset[field]) return [{ key: asset[field], label: asset[field], value: valueBase }]
    return [{ key: '', label: 'Not set', value: valueBase, asset: { id: asset.id, symbol: asset.symbol } }]
  }))
  return {
    kind: by(({ asset }) => ({ key: asset.kind, label: KIND_LABELS[asset.kind] ?? asset.kind })),
    currency: by(({ asset }) => ({ key: asset.currency, label: asset.currency })),
    country: split('country', 'countries'),
    sector: split('sector', 'sectors'),
    account: group(valued.flatMap((holding) => holding.accounts
      .filter((entry) => Number.isFinite(entry.valueBase) && entry.valueBase > 0)
      .map((entry) => ({ key: String(entry.accountId), label: accountNames.get(entry.accountId) ?? 'Account', value: entry.valueBase }))))
  }
}
