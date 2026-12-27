import {parseJSON} from './input.mjs'
import { readFile } from 'node:fs/promises'
import { auditRuns } from './retrieval.mjs'
import { audit } from './audit.mjs'

const files = new Map([['/input.mjs','input.mjs'],['/retrieval.mjs','retrieval.mjs'], ['/', 'index.html'], ['/audit.mjs','audit.mjs'], ['/sample.json','sample.json'], ['/inventory.json','inventory.json']])
export async function handle(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Cache-Control', 'no-store')
  try {
    if (req.method === 'GET' && files.has(req.url)) {
      const type = req.url === '/' ? 'text/html' : req.url.endsWith('json') ? 'application/json' : 'text/javascript'
      res.setHeader('Content-Type', type + '; charset=utf-8')
      return res.end(await readFile(new URL(files.get(req.url), import.meta.url)))
    }
    if (req.method !== 'POST' || !['/audit','/runs'].includes(req.url)) return res.writeHead(404).end()
    if (req.headers['content-type']?.split(';')[0] !== 'application/json') return res.writeHead(415).end()
    let bytes = 0
    const chunks = []
    for await (const chunk of req) {
      bytes += chunk.length
      if (bytes > 2000000) return res.writeHead(413).end()
      chunks.push(chunk)
    }
    const input = parseJSON(Buffer.concat(chunks))
    const {pairs, threshold, budget, inventory} = input
    const report = req.url === '/runs' ? auditRuns(input) : audit(pairs, threshold, budget, inventory)
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify(report))
  } catch {
    res.writeHead(req.method === 'GET' ? 500 : 400).end('Cannot process request')
  }
}
