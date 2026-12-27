import test from 'node:test'
import assert from 'node:assert/strict'
import {auditRuns} from './retrieval.mjs'

function top(good,bad) {
  return auditRuns({
    qrels:'q 0 hit 1\nq 0 miss 0',
    baseline:'q Q0 hit 1 1 a\nq Q0 miss 2 0 a',
    candidate:'q Q0 miss 1 '+bad+' b\nq Q0 hit 2 '+good+' b',k:1
  })
}

test('false binary ties no longer turn a win or loss into review',()=>{
  for(const [higher,lower] of [
    ['9007199254740993','9007199254740992'],
    ['0.30000000000000001','.3'],
    ['1e-9999','1e-10000'],
    ['1e-999','-0.0'],
    ['0','-1e-999'],
    ['-2.0','-2.000000000000000001'],
    ['-1e-999','-1e-998'],
  ]){
    assert.ok(Number(higher)===Number(lower))
    const win=top(higher,lower), loss=top(lower,higher)
    assert.equal(win.decision,'WITHIN BUDGET')
    assert.equal(loss.decision,'HOLD')
    assert.equal(win.candidate,1)
    assert.equal(loss.candidate,0)
    assert.equal(win.evidence[0].candidate.collapsedBoundaries,1)
    assert.equal(loss.evidence[0].candidate.tiedSlots,0)
  }
})

test('equivalent representations remain tied',()=>{
  for(const [a,b] of [['000.1200','12e-2'],['+1.','01'],['-.32','-320E-3'],['-0','0e100']]){
    const r=top(a,b)
    assert.equal(r.decision,'REVIEW')
    assert.equal(r.candidate,0.5)
    assert.equal(r.evidence[0].candidate.collapsedBoundaries,0)
  }
})

test('reject oversized and ambiguous scores before sorting',()=>{
  assert.equal(top('1'.repeat(128),'0').candidate,1)
  for(const bad of ['1'.repeat(129),'1e-10001','1e999','++1','1.2.3','--1','1e','.','NaN'])
    assert.throws(()=>top(bad,'1'),/score/)
})
