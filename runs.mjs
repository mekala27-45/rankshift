import {readFileSync, statSync} from 'node:fs'
import {auditRuns, example} from './retrieval.mjs'

function read(path) {
  const info = statSync(path)
  if (!info.isFile() || info.size > 2000000) throw Error('Expected a file up to 2 MB')
  return readFileSync(path, 'utf8')
}

try {
  const args = process.argv.slice(2)
  const demo = args.length === 1 && args[0] === '--example'
  if (!demo && (args.length < 3 || args.length > 7 || args.some(x=>!x.trim())))
    throw Error('Usage: node runs.mjs judgments baseline candidate [k] [threshold] [budget] [inventory.json]')
  const [qrels, baseline, candidate] = demo ? example : args.slice(0,3).map(read)
  const [k=10, threshold=0.1, budget=0] = demo ? [2] : args.slice(3,6).map(Number)
  const inventory = args.length === 7 ? JSON.parse(read(args[6])) : undefined
  const report = auditRuns({qrels, baseline, candidate, k, threshold, budget, inventory})
  console.log(JSON.stringify(report, null, 2))
  process.exitCode = {'WITHIN BUDGET':0, HOLD:1, REVIEW:3}[report.decision]
} catch (error) {
  console.error(error.message)
  process.exitCode = 2
}
