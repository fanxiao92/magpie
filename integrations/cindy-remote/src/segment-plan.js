import { diagnosticError } from "./diagnostics.js"

export const maxSegments = 8

// The planner has already grouped tool exchanges and checked the input
// budget. Subdivide only at those boundaries, never inside a group.
export function segmentPlan(parts,budget,methods) {
  const splits = []
  function split(index,cut) {
    const group = parts[index]
    if (!Number.isSafeInteger(index) || index < 1 || !group || parts.length >= maxSegments ||
        !Number.isSafeInteger(cut) || cut < 1 || cut >= group.length ||
        (splits.length && index <= splits.at(-1)[0])) throw diagnosticError("protocol_invalid")
    parts.splice(index,1,group.slice(0,cut),group.slice(cut))
    splits.push([index,cut])
  }
  return {
    ...methods, splits,
    get length() { return parts.length },
    restore(saved=[]) {
      if (!Array.isArray(saved) || saved.length > maxSegments-parts.length) throw diagnosticError("protocol_invalid")
      for (const row of saved) {
        if (!Array.isArray(row) || row.length !== 2) throw diagnosticError("protocol_invalid")
        split(...row)
      }
    },
    refine(next,elapsed) {
      if (!(elapsed >= 100_000) || parts.length >= maxSegments) return
      const group = parts[next]
      if (!group || group.length < 2) return
      const size = group.reduce((total,row)=>total+row.tokens,0)
      if (size < budget/2) return
      let prefix = 0, best = size, cut
      for (let i=1;i<group.length;i++) {
        prefix += group[i-1].tokens
        const difference = Math.abs(size-2*prefix)
        if (difference < best) { best=difference; cut=i }
      }
      // Avoid another paid request for a tiny remainder.
      if (best <= size/2) split(next,cut)
    },
  }
}
