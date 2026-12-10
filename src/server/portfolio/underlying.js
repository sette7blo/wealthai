// What the owner owns underneath, once funds are seen through: each company once, its
// direct part and its part through each fund whose holdings were saved. A
// fund's unlisted rest and a fund without holdings stay as themselves, so the
// shares add up to the whole portfolio. Pure. instruction.md 9.14.

const FUND_KINDS = new Set(['etf', 'fund'])
const SUFFIXES = new Set(['inc', 'incorporated', 'corp', 'corporation', 'co', 'company', 'ltd', 'limited', 'plc', 'sa', 'ag', 'nv', 'se', 'llc', 'lp', 'pbc', 'the', 'com', 'class', 'shares', 'and'])

// "Amazon.com, Inc." and "Amazon" are both "amazon"; "Transat A.T. Inc." is
// "transat". Single letters (share classes, initials) are dropped.
export function companyKey(name) {
  return String(name ?? '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').split(' ')
    .filter((word) => word.length > 1 && !SUFFIXES.has(word)).join(' ')
}

// "MFC.TO", "MFC:US" and "MFC" are the same ticker.
const baseTicker = (symbol) => String(symbol ?? '').toUpperCase().split(/[.:]/)[0]

// One name the start of the other, word for word: "alphabet" and "alphabet
// class". Only owned assets are matched, so a short shared start is enough.
function sameCompany(a, b) {
  if (!a || !b) return false
  if (a === b) return true
  const [short, long] = a.length < b.length ? [a, b] : [b, a]
  return short.length >= 4 && long.startsWith(`${short} `)
}

// holdings: [{ asset, valueBase }] valued and open, cash included as
// { asset: { kind: 'cash' } }; breakdowns: asset id -> { holdings }.
// Null when no fund held has holdings saved.
export function underlying(holdings, breakdowns = new Map()) {
  const valued = holdings.filter((holding) => Number.isFinite(holding.valueBase) && holding.valueBase > 0)
  if (!valued.some(({ asset }) => FUND_KINDS.has(asset.kind) && breakdowns.get(asset.id)?.holdings?.length)) return null
  const direct = valued.filter(({ asset }) => asset.kind !== 'cash' && !FUND_KINDS.has(asset.kind))
  const owned = direct.map(({ asset, valueBase }) => ({ asset, valueBase, key: companyKey(asset.name) || asset.symbol.toLowerCase() }))
  const entries = new Map()
  const entry = (key, fields) => {
    if (!entries.has(key)) entries.set(key, { key, valueBase: 0, directBase: 0, through: new Map(), ...fields })
    return entries.get(key)
  }

  // The same company under two listings (MFC and MFC.TO) is one row.
  for (const { asset, valueBase, key } of owned) {
    const target = entry(`c:${key}`, { label: asset.name, symbol: asset.symbol, assetId: asset.id, kind: 'company' })
    target.valueBase += valueBase
    target.directBase += valueBase
  }

  const coverage = []
  for (const { asset, valueBase } of valued) {
    if (asset.kind === 'cash') {
      entry('cash', { label: 'Cash', symbol: null, assetId: null, kind: 'cash' }).valueBase += valueBase
      continue
    }
    if (!FUND_KINDS.has(asset.kind)) continue
    const listed = breakdowns.get(asset.id)?.holdings ?? []
    if (!listed.length) {
      entry(`f:${asset.id}`, { label: asset.name, symbol: asset.symbol, assetId: asset.id, kind: 'fund' }).valueBase += valueBase
      continue
    }
    const total = listed.reduce((sum, item) => sum + item.weight, 0)
    const scale = total > 100 ? 100 / total : 1
    for (const item of listed) {
      const key = companyKey(item.name)
      const match = owned.find((candidate) => (item.symbol && baseTicker(item.symbol) === baseTicker(candidate.asset.symbol)) || sameCompany(key, candidate.key))
      const target = match
        ? entry(`c:${match.key}`, {})
        : entry(`c:${key || item.name.toLowerCase()}`, { label: item.name, symbol: item.symbol ?? null, assetId: null, kind: 'company' })
      const part = valueBase * item.weight * scale / 100
      target.valueBase += part
      const via = target.through.get(asset.id) ?? { symbol: asset.symbol, assetId: asset.id, valueBase: 0 }
      via.valueBase += part
      target.through.set(asset.id, via)
    }
    const covered = Math.min(total, 100) / 100
    coverage.push({ symbol: asset.symbol, assetId: asset.id, covered, count: listed.length })
    if (covered < 1) entry(`r:${asset.id}`, { label: `${asset.symbol}, the rest of the fund`, symbol: asset.symbol, assetId: asset.id, kind: 'rest' }).valueBase += valueBase * (1 - covered)
  }

  const totalBase = valued.reduce((sum, holding) => sum + holding.valueBase, 0)
  const share = (value) => (totalBase > 0 ? value / totalBase : 0)
  const rows = [...entries.values()]
    .filter((item) => item.valueBase > 0)
    .map(({ through, directBase, ...item }) => ({
      ...item,
      share: share(item.valueBase),
      directShare: share(directBase),
      through: [...through.values()].sort((a, b) => b.valueBase - a.valueBase).map((via) => ({ symbol: via.symbol, assetId: via.assetId, valueBase: via.valueBase, share: share(via.valueBase) }))
    }))
    .sort((a, b) => b.valueBase - a.valueBase)
  return { rows, coverage }
}
