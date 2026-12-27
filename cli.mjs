import {parseJSON} from './input.mjs'
import {readBytes} from './read-input.mjs'
import { audit } from './audit.mjs'

try {
  const [path, threshold = '0.10', budget = '0', manifest] = process.argv.slice(2)
  if (!path || !budget.trim() || process.argv.length > 6)
    throw Error('Usage: node cli.mjs pairs.json [loss threshold] [allowed count] [inventory.json]')
  const inventory = manifest === undefined ? undefined : parseJSON(readBytes(manifest))
  const report = audit(parseJSON(readBytes(path)), Number(threshold), Number(budget), inventory)
  console.log(JSON.stringify(report, null, 2))
  if (report.decision === 'HOLD') process.exitCode = 1
} catch (error) {
  console.error(error.message)
  process.exitCode = 2
}
