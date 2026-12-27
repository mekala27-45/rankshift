import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {audit} from './audit.mjs'

const row=(x,i,group=String(i))=>({id:String(i),group,base:Math.max(-x,0),candidate:Math.max(x,0)})
const checkBins=r=>{
  assert.equal(r.bins.reduce((s,b)=>s+b.count,0),r.draws)
  assert.equal(r.bins.reduce((s,b)=>s+b.extreme,0),r.extreme)
}

test('swaps use whole group totals, including unequal cluster sizes',()=>{
  const pairs=[row(1,1,'x'),row(1,2,'x'),row(-1,3),row(1,4)]
  const r=audit(pairs).randomization
  // +/-2 +/-1 +/-1 gives two zeroes, four twos and two fours.
  assert.equal(r.p,6/8)
  assert.equal(r.observed,0.5)
  assert.equal(r.active,3)
  assert.equal(r.draws,8)
  checkBins(r)
  assert.equal(audit(pairs.map(x=>({...x,group:x.id}))).randomization.p,10/16)
})

test('zero totals and a single effective group cannot show a two-sided effect',()=>{
  const pairs=[row(1,0,'a'),row(-1,1,'a')]
  const zero=audit(pairs).randomization
  assert.equal(zero.draws,1)
  assert.equal(zero.p,1)
  assert.equal(zero.maximum,0)
  checkBins(zero)
  assert.equal(audit([...pairs,row(1,2)]).randomization.p,1)
})

test('enumeration boundary and finite sampling correction',()=>{
  const run=n=>audit(Array.from({length:n},(_,i)=>row(1,i))).randomization
  const exact=run(16)
  assert.equal(exact.method,'exact')
  assert.equal(exact.p,2/65536)
  const sampled=run(17)
  assert.equal(sampled.method,'sampled')
  assert.equal(sampled.draws,9999)
  assert.equal(sampled.p,(sampled.extreme+1)/10000)
  assert.ok(sampled.p>0)
  checkBins(sampled)
})

test('the Hardcase mean test stays separate from the loss budget',()=>{
  const data=JSON.parse(readFileSync(new URL('sample.json',import.meta.url)))
  const a=audit(data,0.1,8), b=audit(data,0.1,9)
  assert.notEqual(a.decision,b.decision)
  assert.deepEqual(a.randomization,b.randomization)
  const r=a.randomization
  assert.deepEqual([r.active,r.extreme,r.draws,r.p],[58,18,9999,0.0019])
  checkBins(r)
})
