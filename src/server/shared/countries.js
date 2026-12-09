// One name per country, whatever a fact sheet calls it, so the allocation
// never shows "USA" and "United States" as two slices. Pure.
const ALIASES = {
  us: 'United States', usa: 'United States', 'u.s.': 'United States', 'u.s.a.': 'United States', 'united states of america': 'United States', 'etats-unis': 'United States', 'états-unis': 'United States',
  uk: 'United Kingdom', 'u.k.': 'United Kingdom', 'great britain': 'United Kingdom', britain: 'United Kingdom', england: 'United Kingdom',
  'korea, republic of': 'South Korea', korea: 'South Korea', 'republic of korea': 'South Korea',
  'taiwan, province of china': 'Taiwan', holland: 'Netherlands', 'the netherlands': 'Netherlands',
  'hong kong sar': 'Hong Kong', 'china (mainland)': 'China', "people's republic of china": 'China'
}

const titleCase = (name) => name.replace(/\S+/g, (word) => (word.length <= 3 && word === word.toUpperCase() ? word : word[0].toUpperCase() + word.slice(1)))

export function countryName(name) {
  if (name === null || name === undefined) return null
  const clean = String(name).trim().replace(/\s+/g, ' ')
  if (!clean) return null
  return ALIASES[clean.toLowerCase()] ?? titleCase(clean)
}
