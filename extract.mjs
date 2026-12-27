import {parseJSON} from './input.mjs'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
const read = name => parseJSON(readFileSync(join(process.argv[2], name+'.json')))
function extract(rows, groups) {
  const pairs = new Map()
  groups.forEach((ids, i) => {
    for (const id of ids) {
      if (pairs.has(id)) throw Error('Duplicate query in inventory')
      pairs.set(id, {id, group: String(i)})
    }
  })
  for (const {method, query_id, status, metrics} of rows) {
    const key = method === 'base_encoder' ? 'base' : method === 'hard_contrastive' ? 'candidate' : null
    if (!key) continue
    const pair = pairs.get(query_id)
    if (!pair || key in pair || status !== 'completed') throw Error('Invalid result for ' + query_id)
    pair[key] = metrics.ndcg10
  }
  if (pairs.size !== 300 || [...pairs.values()].some(p => !Number.isFinite(p.base) || !Number.isFinite(p.candidate))) {
    throw Error('Expected 300 complete pairs')
  }
  return [...pairs.values()]
}
console.log(JSON.stringify(extract(read('main-rows'), read('test-groups')), null, 2))
