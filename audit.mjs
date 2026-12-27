import {wellFormed} from './input.mjs'

/** Paired, query-weighted retrieval audit. Scores must be in [0, 1]. */
export function audit(input, threshold = 0.1, budget = 0, inventory = undefined) {
  if (!Array.isArray(input) || !input.length || input.length > 10000)
    throw Error('Supply 1 to 10,000 paired scores')
  if (!(Number.isFinite(threshold) && threshold > 0 && threshold <= 1) ||
      !Number.isSafeInteger(budget) || budget < 0)
    throw Error('Expected a threshold in (0,1] and a nonnegative integer budget')

  const seen = new Set(), clusters = new Map()
  const valid = x => typeof x === 'string' && wellFormed(x) && x.trim() === x && x.length > 0 && x.length <= 128
  const rows = input.map((item, index) => {
    const {id, group = id, base, candidate} = item ?? {}
    if (!valid(id) || !valid(group) || seen.has(id) ||
        ![base, candidate].every(x => Number.isFinite(x) && x >= 0 && x <= 1))
      throw Error('Invalid or duplicate pair at row ' + (index + 1))
    seen.add(id)
    const delta = candidate - base
    const severe = isSevere(delta, threshold)
    return {id, group, base, candidate, delta, severe}
  }).sort((a,b) => compareId(a.id, b.id))

  const coverage = inventory === undefined ? null : reconcile(rows, inventory)

  // Fix both accumulation order and the mapping from bootstrap draws to groups.
  for (const {group, delta} of rows) {
    const block = clusters.get(group) ?? {group, count: 0, sum: 0}
    block.count++
    block.sum += delta
    clusters.set(group, block)
  }
  rows.sort((a,b) => a.delta - b.delta)
  const mean = key => rows.reduce((s,r) => s + r[key], 0) / rows.length
  const count = fn => rows.filter(fn).length
  const losses = count(r => r.delta < 0), wins = count(r => r.delta > 0)
  const severe = count(r => r.severe)
  const report = {
    coverage, total: rows.length, groups: clusters.size, base: mean('base'), candidate: mean('candidate'),
    change: mean('delta'), wins, losses, ties: rows.length - wins - losses,
    lostAll: count(r => r.base > 0 && r.candidate === 0),
    traffic: frontier([...clusters.values()], rows.length, mean('delta')),
    randomization: pairedRandomization([...clusters.values()], rows.length),
    interval: bootstrap([...clusters.values()]), threshold, budget, severe,
    decision: severe > budget ? 'HOLD' : 'WITHIN BUDGET', rows
  }
  report.leaveOneOut = leaveOneOut(report)
  return report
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

const compareId = (a,b) => a < b ? -1 : a > b ? 1 : 0

// Group shares may range from zero to twice their observed values. In units
// of queries, each group can give or receive at most its original count.
// Pair high-gain donors with low-gain recipients until the means meet.
function frontier(blocks, total, change) {
  const groups = blocks.map(b => ({id:b.group, left:b.count, gain:b.sum / b.count}))
    .sort((a,b) => a.gain - b.gain || compareId(a.id,b.id))
  const moves = []
  let low = 0, high = groups.length - 1, moved = 0
  let breakEven = change <= 0 ? 0 : null
  while (low < high) {
    const to = groups[low], from = groups[high]
    const gap = from.gain - to.gain
    if (gap <= 0) break
    const units = Math.min(from.left, to.left)
    const mass = units / total
    const next = change - mass * gap
    if (breakEven === null && next <= 0)
      breakEven = moved / total + change / gap
    moved += units
    moves.push({from:from.id, to:to.id, mass, moved:moved/total, change:next})
    change = next
    from.left -= units
    to.left -= units
    if (!from.left) high--
    if (!to.left) low++
  }
  return {maxMultiplier:2, breakEven, moves}
}

// A partial last transfer interpolates exactly on the piecewise linear curve.
export function stress(report, budget) {
  if (!Number.isFinite(budget) || budget < 0 || budget > 1)
    throw Error('Traffic budget must be a fraction in [0,1]')
  let moved = 0, change = report.change
  const transfers = []
  for (const step of report.traffic.moves) {
    if (moved >= budget) break
    const end = Math.min(step.moved, budget)
    const mass = end - moved
    transfers.push({from:step.from, to:step.to, mass})
    change = end === step.moved ? step.change :
      change + (step.change - change) * mass / (step.moved - moved)
    moved = end
  }
  return {budget, moved, change, transfers}
}

// Check a frozen partition independently of the score export. Group names can
// change, but splitting or merging a group changes the bootstrap distribution.
export function inventoryIndex(inventory) {
  if (!Array.isArray(inventory) || !inventory.length || inventory.length > 10000)
    throw Error('Expected an inventory of 1 to 10,000 groups')
  const expected = new Map()
  for (const [index, ids] of inventory.entries()) {
    if (!Array.isArray(ids) || !ids.length || ids.length + expected.size > 10000)
      throw Error('Invalid inventory group or too many queries')
    for (const id of ids) {
      if (typeof id !== 'string' || !wellFormed(id) || !id || id.length > 128 || id !== id.trim() || expected.has(id))
        throw Error('Invalid or duplicate inventory ID')
      expected.set(id, index)
    }
  }
  return expected
}

function reconcile(rows, inventory) {
  const expected = inventoryIndex(inventory)
  const forward = new Map(), reverse = new Map()
  let extra = 0
  for (const {id, group} of rows) {
    if (!expected.has(id)) {
      extra++
      continue
    }
    const index = expected.get(id)
    expected.delete(id)
    if (forward.has(index) && forward.get(index) !== group)
      throw Error('Inventory group was split')
    if (reverse.has(group) && reverse.get(group) !== index)
      throw Error('Inventory groups were merged')
    forward.set(index, group)
    reverse.set(group, index)
  }
  if (expected.size || extra)
    throw Error('Inventory mismatch: ' + expected.size + ' missing, ' + extra + ' unexpected')
  return {queries:rows.length, groups:inventory.length}
}

// Allow a rounding error at the inclusive loss boundary.
export function isSevere(delta, threshold) {
  return delta < 0 && -delta >= threshold * (1 - 8 * Number.EPSILON)
}

// Remove each whole group once. Keep the policy fixed and the full audit intact.
// Prefix and suffix sums avoid subtracting a dominant group from the total.
export function leaveOneOut(report, guaranteedIds, uncertainIds) {
  if (report.groups < 2) return null
  const blocks = new Map()
  let guaranteed = 0, possible = 0
  for (const row of report.rows) {
    const block = blocks.get(row.group) ??
      {group:row.group, count:0, sum:0, guaranteed:0, possible:0}
    const certain = guaranteedIds ? guaranteedIds.has(row.id) : row.severe
    if (certain) {
      block.guaranteed++
      guaranteed++
    }
    if (certain || uncertainIds?.has(row.id)) {
      block.possible++
      possible++
    }
    block.count++
    block.sum += row.delta
    blocks.set(row.group, block)
  }
  const list = [...blocks.values()]
  const suffix = Array(list.length + 1).fill(0)
  for (let i=list.length-1; i>=0; i--) suffix[i] = suffix[i+1] + list[i].sum
  let prefix = 0, flips = 0
  const cases = list.map((b,i)=>{
    const remaining = report.total - b.count
    const change = (prefix + suffix[i+1]) / remaining
    prefix += b.sum
    const low = guaranteed - b.guaranteed, high = possible - b.possible
    const decision = low > report.budget ? 'HOLD' :
      high > report.budget ? 'REVIEW' : 'WITHIN BUDGET'
    const flipped = decision !== report.decision
    if (flipped) flips++
    return {group:b.group, remaining, change, guaranteed:low, possible:high, decision, flipped}
  })
  cases.sort((a,b)=>Number(b.flipped)-Number(a.flipped) ||
    Math.abs(b.change-report.change)-Math.abs(a.change-report.change) ||
    compareId(a.group,b.group))
  return {flips,cases}
}

// Paired randomization under exchangeable system labels. A swap negates a
// whole block sum, so large groups retain their original query weight.
function pairedRandomization(blocks, total) {
  const gains = blocks.map(b => b.sum).filter(x => x !== 0)
  const active = gains.length
  const exact = active <= 16
  const draws = exact ? 2 ** active : Math.min(9999, Math.floor(4000000 / active))
  const limit = gains.reduce((s,x) => s + Math.abs(x), 0)
  const observed = Math.abs(gains.reduce((s,x) => s + x, 0))
  // Include ties despite roundoff in the order of signed additions.
  const tolerance = Number.EPSILON * (active + 1) * limit
  const bins = Array.from({length:24}, () => ({count:0, extreme:0}))
  let extreme = 0
  const seed = 20261226
  let state = seed
  for (let d=0; d<draws; d++) {
    let sum = 0
    for (let i=0; i<active; i++) {
      // Park-Miller generator. The product stays within exact integer range.
      if (!exact) state = (state * 16807) % 2147483647
      const swap = exact ? (d & (1 << i)) !== 0 : state > 1073741823
      sum += swap ? -gains[i] : gains[i]
    }
    const magnitude = Math.abs(sum)
    const bin = bins[limit ? Math.min(bins.length-1, Math.floor(magnitude/limit*bins.length)) : 0]
    bin.count++
    if (magnitude >= observed - tolerance) {
      bin.extreme++
      extreme++
    }
  }
  return {method:exact?'exact':'sampled', active, draws, extreme,
    seed:exact?null:seed, p:exact?extreme/draws:(extreme+1)/(draws+1),
    observed:observed/total, maximum:limit/total, bins}
}
