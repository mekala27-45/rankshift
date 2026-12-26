/** Paired, query-weighted retrieval audit. Scores must be in [0, 1]. */
export function audit(input, threshold = 0.1, budget = 0) {
  if (!Array.isArray(input) || !input.length || input.length > 10000)
    throw Error('Supply 1 to 10,000 paired scores')
  if (!(Number.isFinite(threshold) && threshold > 0 && threshold <= 1) ||
      !Number.isSafeInteger(budget) || budget < 0)
    throw Error('Expected a threshold in (0,1] and a nonnegative integer budget')

  const seen = new Set(), clusters = new Map()
  const valid = x => typeof x === 'string' && x.trim() === x && x.length > 0 && x.length <= 128
  const rows = input.map((item, index) => {
    const {id, group = id, base, candidate} = item ?? {}
    if (!valid(id) || !valid(group) || seen.has(id) ||
        ![base, candidate].every(x => Number.isFinite(x) && x >= 0 && x <= 1))
      throw Error('Invalid or duplicate pair at row ' + (index + 1))
    seen.add(id)
    const delta = candidate - base
    const block = clusters.get(group) ?? {count: 0, sum: 0}
    block.count++
    block.sum += delta
    clusters.set(group, block)
    // Allow a rounding error at the inclusive loss boundary.
    const severe = delta < 0 && -delta >= threshold * (1 - 8 * Number.EPSILON)
    return {id, group, base, candidate, delta, severe}
  }).sort((a,b) => a.delta - b.delta)
  const mean = key => rows.reduce((s,r) => s + r[key], 0) / rows.length
  const count = fn => rows.filter(fn).length
  const losses = count(r => r.delta < 0), wins = count(r => r.delta > 0)
  const severe = count(r => r.severe)
  return {
    total: rows.length, groups: clusters.size, base: mean('base'), candidate: mean('candidate'),
    change: mean('delta'), wins, losses, ties: rows.length - wins - losses,
    lostAll: count(r => r.base > 0 && r.candidate === 0),
    interval: bootstrap([...clusters.values()]), threshold, budget, severe,
    decision: severe > budget ? 'HOLD' : 'WITHIN BUDGET', rows
  }
}

// Sample entire groups with replacement. Preserve unequal group sizes in the denominator.
function bootstrap(blocks) {
  if (blocks.length < 2) return null
  let seed = 20261226
  const samples = []
  for (let draw = 0; draw < 2000; draw++) {
    let sum = 0, n = 0
    for (let i = 0; i < blocks.length; i++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
      const block = blocks[Math.floor(seed / 4294967296 * blocks.length)]
      sum += block.sum
      n += block.count
    }
    samples.push(sum / n)
  }
  samples.sort((a,b) => a - b)
  return [samples[49], samples[1949]]
}
