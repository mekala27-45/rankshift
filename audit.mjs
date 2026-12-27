/** Paired, query-weighted retrieval audit. Scores must be in [0, 1]. */
export function audit(input, threshold = 0.1, budget = 0) {
  if (!Array.isArray(input) || !input.length || input.length > 10000)
    throw Error('Supply 1 to 10,000 paired scores')
  if (!(Number.isFinite(threshold) && threshold > 0 && threshold <= 1) ||
      !Number.isSafeInteger(budget) || budget < 0)
    throw Error('Expected a threshold in (0,1] and a nonnegative integer budget')

  const seen = new Set(), clusters = new Map()
  const valid = x => typeof x === 'string' && x.trim() === x && x.length > 0 && x.length <= 128
  const rows = Array.from(input, (item, index) => {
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
    sensitivity: omitGroups(clusters, rows.length),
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

// Prefix and suffix sums avoid subtracting a large omitted block from
// a nearly identical total. Every retained query still has weight one.
function omitGroups(clusters, total) {
  if (clusters.size < 2) return null
  const blocks = Array.from(clusters)
  const suffix = new Float64Array(blocks.length + 1)
  for (let i = blocks.length - 1; i >= 0; i--)
    suffix[i] = suffix[i + 1] + blocks[i][1].sum

  let prefix = 0, low = null, high = null
  const omissions = blocks.map(([group, block], i) => {
    const retained = total - block.count
    const change = (prefix + suffix[i + 1]) / retained
    prefix += block.sum
    const result = {group, retained, change}
    if (!low || change < low.change) low = result
    if (!high || change > high.change) high = result
    return result
  })
  return {low, high, omissions}
}
