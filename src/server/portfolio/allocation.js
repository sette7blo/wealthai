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
    byKey.set(entry.key, current)
  }
  return [...byKey.values()]
    .map((slice) => ({ ...slice, share: total > 0 ? slice.valueBase / total : 0 }))
    .sort((a, b) => b.valueBase - a.valueBase)
}

// holdings: [{ asset, valueBase, accounts: [{ accountId, valueBase }] }]; accounts: id -> name
export function allocation(holdings, accountNames) {
  const valued = holdings.filter((holding) => Number.isFinite(holding.valueBase) && holding.valueBase > 0)
  const by = (pick) => group(valued.map((holding) => ({ ...pick(holding), value: holding.valueBase })))
  return {
    kind: by(({ asset }) => ({ key: asset.kind, label: KIND_LABELS[asset.kind] ?? asset.kind })),
    currency: by(({ asset }) => ({ key: asset.currency, label: asset.currency })),
    // Cash has no country or sector; it is its own slice, not "Not set".
    country: by(({ asset }) => (asset.kind === 'cash' ? CASH_SLICE : { key: asset.country ?? '', label: asset.country ?? 'Not set' })),
    sector: by(({ asset }) => (asset.kind === 'cash' ? CASH_SLICE : { key: asset.sector ?? '', label: asset.sector ?? 'Not set' })),
    account: group(valued.flatMap((holding) => holding.accounts
      .filter((entry) => Number.isFinite(entry.valueBase) && entry.valueBase > 0)
      .map((entry) => ({ key: String(entry.accountId), label: accountNames.get(entry.accountId) ?? 'Account', value: entry.valueBase }))))
  }
}
