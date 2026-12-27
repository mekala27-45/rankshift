import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {audit} from './audit.mjs'
import {auditRuns, example} from './retrieval.mjs'

test('all 247 omissions agree with direct filtering at the sample boundary',()=>{
  const sample=JSON.parse(readFileSync(new URL('sample.json',import.meta.url)))
  const report=audit(sample,0.1,8)
  assert.equal(report.decision,'HOLD')
  assert.equal(report.leaveOneOut.flips,9)
  assert.equal(new Set(report.leaveOneOut.cases.map(c=>c.group)).size,247)
  for(const [i,c] of report.leaveOneOut.cases.entries()){
    const rest=sample.filter(r=>(r.group??r.id)!==c.group)
    const severe=rest.filter(r=>r.base-r.candidate>=0.1).length
    const change=rest.reduce((s,r)=>s+(r.candidate-r.base),0)/rest.length
    assert.ok(change>0 && Math.abs(change-c.change)<1e-13)
    assert.equal(c.remaining,rest.length)
    assert.equal(c.guaranteed,severe)
    assert.equal(c.possible,severe)
    assert.equal(c.decision,severe>8?'HOLD':'WITHIN BUDGET')
    assert.equal(c.flipped,i<9)
  }
})

test('raw tie policy matches independent rescoring of each remaining group',()=>{
  const inventory=[['refund','export'],['reset']]
  const [qrels,baseline,candidate]=example
  for(const threshold of [0.08,0.1,0.2]){
    const report=auditRuns({qrels,baseline,candidate,k:2,threshold,inventory})
    for(const c of report.leaveOneOut.cases){
      const ids=inventory.find(group=>!group.includes(c.group))
      const [qrels,baseline,candidate]=example.map(text=>text.split('\n')
        .filter(row=>ids.includes(row.split(' ')[0])).join('\n'))
      const direct=auditRuns({qrels,baseline,candidate,k:2,threshold,inventory:[ids]})
      assert.equal(c.decision,direct.decision)
      assert.equal(c.guaranteed,direct.tiePolicy.guaranteed)
      assert.equal(c.possible,direct.tiePolicy.possible)
      assert.equal(direct.leaveOneOut,null)
    }
  }
})

test('dropping a dominant group preserves a tiny remaining score',()=>{
  const a={id:'x',base:0,candidate:1}
  const b={id:'y',base:0,candidate:1e-20}
  const r=audit([a,b])
  assert.equal(r.leaveOneOut.cases.find(c=>c.group==='x').change,1e-20)
  assert.equal(audit([a,{...b,group:'x'}]).leaveOneOut,null)
})
