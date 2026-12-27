import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { audit } from './audit.mjs'

const sample = JSON.parse(readFileSync(new URL('sample.json',import.meta.url)))
const row = {id:'a',base:0.3,candidate:0.2}
test('reconciles every held-out query and the published means', () => {
  const r = audit(sample)
  assert.deepEqual([r.total,r.groups,r.wins,r.ties,r.losses,r.lostAll,r.severe],[300,247,39,240,21,1,9])
  assert.equal(r.base.toFixed(4),'0.6451')
  assert.equal(r.candidate.toFixed(4),'0.6602')
  assert.equal(r.rows[0].id,'729')
  assert.equal(r.decision,'HOLD')
})
test('boundary is inclusive and budget equality passes', () => {
  assert.equal(audit([row]).severe,1)
  assert.equal(audit([row],0.1,1).decision,'WITHIN BUDGET')
  assert.equal(audit([row],0.101).severe,0)
})
test('resamples whole groups, retaining query weights', () => {
  const data = [{id:'a',group:'x',base:1,candidate:0},{id:'b',group:'x',base:0,candidate:1},
    {id:'c',group:'y',base:0,candidate:1}]
  assert.deepEqual(audit(data).interval,[0,1])
  assert.equal(audit(data).change,1/3)
  assert.equal(audit(data.slice(0,2)).interval,null)
})
test('rejects broken denominators', () => {
  for (const rows of [[],[row,row],[null],[{...row,id:' '}],[{...row,group:2}],Array(10001).fill(row)])
    assert.throws(() => audit(rows))
})
test('rejects malformed scores and policies', () => {
  for (const base of [NaN,Infinity,null,undefined,-1,1.01,'0.2'])
    assert.throws(() => audit([{...row,base}]))
  for (const args of [[0],[1.01],[NaN],[0.1,-1],[0.1,0.5]]) assert.throws(() => audit([row],...args))
})
test('CLI separates policy failure from invalid input', () => {
  const run = (...args) => spawnSync(process.execPath,['cli.mjs','sample.json',...args]).status
  assert.equal(run(),1)
  assert.equal(run('0.1','9'),0)
  assert.equal(run('oops'),2)
})
test('one large group outweighs a singleton and invalid candidate scores fail closed', () => {
  const large = Array.from({length:99}, (_,i)=>({id:String(i),group:'big',base:1,candidate:0}))
  const small = {id:'s',group:'small',base:0,candidate:1}
  assert.equal(audit([...large,small]).change,-0.98)
  for(const candidate of [null,NaN,1.5]) assert.throws(()=>audit([{...small,candidate}]))
  assert.equal(audit([{...small,base:0.1+0.2,candidate:0.3}]).severe,0)
})

test('sparse arrays cannot silently dilute scores', () => {
  assert.throws(() => audit([row,,]), /row 2/)
})
test('group exclusions agree with a direct rebuild of every sample slice', () => {
  const {sensitivity: s} = audit(sample)
  assert.equal(s.omissions.length,247)
  for (const x of s.omissions) {
    const kept = sample.filter(r => r.group !== x.group)
    assert.equal(x.retained,kept.length)
    const mean = kept.reduce((sum,r)=>sum+(r.candidate-r.base),0)/kept.length
    assert.ok(Math.abs(mean-x.change)<1e-14)
  }
  assert.equal(s.low.change,Math.min(...s.omissions.map(x=>x.change)))
  assert.equal(s.high.change,Math.max(...s.omissions.map(x=>x.change)))
})
test('a single cluster can reverse the mean, one group has no counterfactual', () => {
  const gain = {id:'g',group:'a',base:0,candidate:1}
  const loss = {id:'l',group:'b',base:0.25,candidate:0}
  const r = audit([gain,loss,{...loss,id:'m'}])
  assert.ok(r.change>0)
  assert.deepEqual(r.sensitivity.low,{group:'a',retained:2,change:-0.25})
  assert.deepEqual(r.sensitivity.high,{group:'b',retained:1,change:1})
  assert.equal(audit([gain]).sensitivity,null)
})
