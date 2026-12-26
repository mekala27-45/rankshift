import { readFileSync } from 'node:fs'
import { audit } from './audit.mjs'

try {
  const [path, threshold = '0.10', budget = '0'] = process.argv.slice(2)
  if (!path || !budget.trim() || process.argv.length > 5)
    throw Error('Usage: node cli.mjs pairs.json [loss threshold] [allowed count]')
  const report = audit(JSON.parse(readFileSync(path, 'utf8')), Number(threshold), Number(budget))
  console.log(JSON.stringify(report, null, 2))
  if (report.decision === 'HOLD') process.exitCode = 1
} catch (error) {
  console.error(error.message)
  process.exitCode = 2
}
