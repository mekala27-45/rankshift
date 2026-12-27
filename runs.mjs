import {decode, parseJSON} from './input.mjs'
import {readBytes} from './read-input.mjs'
import {auditRuns, example} from './retrieval.mjs'

try {
  const args = process.argv.slice(2)
  const demo = args.length === 1 && args[0] === '--example'
  if (!demo && (args.length < 3 || args.length > 7 || args.some(x=>!x.trim())))
    throw Error('Usage: node runs.mjs judgments baseline candidate [k] [threshold] [budget] [inventory.json]')
  const [qrels, baseline, candidate] = demo ? example : args.slice(0,3).map(path=>decode(readBytes(path)))
  const [k=10, threshold=0.1, budget=0] = demo ? [2] : args.slice(3,6).map(Number)
  const inventory = args.length === 7 ? parseJSON(readBytes(args[6])) : undefined
  const report = auditRuns({qrels, baseline, candidate, k, threshold, budget, inventory})
  console.log(JSON.stringify(report, null, 2))
  process.exitCode = {'WITHIN BUDGET':0, HOLD:1, REVIEW:3}[report.decision]
} catch (error) {
  console.error(error.message)
  process.exitCode = 2
}
