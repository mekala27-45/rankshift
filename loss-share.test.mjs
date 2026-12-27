import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {audit} from './audit.mjs'
import {breakdown} from './loss-share.mjs'
const data = JSON.parse(readFileSync(new URL('./sample.json',import.meta.url)))
test('the review curve reconciles with the 300 published pairs',()=>{
  const {rows} = audit(data)
  const {total,ranked} = breakdown(rows)
  assert.equal(ranked.length,21)
  assert.equal(ranked[0].id,'729')
  assert.equal(ranked[1].id,'452')
  assert.deepEqual([1,5,9,21].map(n=>(100*ranked[n-1].share).toFixed(1)),['18.2','46.4','71.4','100.0'])
  const raw = data.map(r=>Math.max(0,r.base-r.candidate)).sort((a,b)=>b-a)
  assert.ok(Math.abs(raw.reduce((a,b)=>a+b,0)-total)<1e-12)
  ranked.forEach((r,i)=>assert.ok(Math.abs(raw.slice(0,i+1).reduce((a,b)=>a+b,0)-r.cumulative)<1e-12))
})
test('no decline means an empty queue, not a division by zero',()=>{
  assert.deepEqual(breakdown([{delta:0},{delta:1}]),{total:0,ranked:[]})
})
test('stable tie order, no mutation and no cancellation by gains',()=>{
  const a=[{id:'z',delta:-0.25},{id:'gain',delta:1},{id:'a',delta:-0.25}]
  const result=breakdown(a)
  assert.deepEqual(result,breakdown([...a].reverse()))
  assert.equal(result.total,0.5)
  assert.equal(result.ranked[0].share,0.5)
  assert.equal(result.ranked[0].id,'a')
  assert.equal(a[0].id,'z')
})
