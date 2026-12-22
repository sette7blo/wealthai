// What buying some units would do to a holding's weight. The money comes from
// the cash the portfolio tracks as far as it goes, which leaves the total as
// it is; the rest is new money, which adds to it. Before fees.
// instruction.md 9.16. Pure.
export function purchaseEffect({ quantity, priceBase, heldBase, totalBase, cashBase }) {
  const weight = heldBase !== null && totalBase > 0 ? heldBase / totalBase : heldBase === 0 ? 0 : null
  if (!quantity || priceBase === null || heldBase === null) return { weight, weightAfter: null, costBase: null, newMoneyBase: null }
  const costBase = quantity * priceBase
  const newMoneyBase = Math.max(0, costBase - Math.max(0, cashBase))
  const totalAfter = totalBase + newMoneyBase
  return { weight, weightAfter: totalAfter > 0 ? (heldBase + costBase) / totalAfter : null, costBase, newMoneyBase }
}
