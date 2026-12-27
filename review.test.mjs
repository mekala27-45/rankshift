import test from 'node:test'
import assert from 'node:assert/strict'
import {auditRuns,compareRuns,example} from './retrieval.mjs'

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-12,a+' vs '+b)
test('a hypothetical grade does not overwrite the observed decision',()=>{
  const [qrels,baseline,candidate]=example
  const args={qrels,baseline,candidate,k:2}
  const old=auditRuns(args)
  const entry=old.review.items[0]
  assert.deepEqual([entry.id,entry.doc,old.review.grade],['reset','blog',3])
  close(entry.observed,-0.08688267143572004)
  close(entry.simulated,0.12895093574484728)
  const confirmed=auditRuns({...args,qrels:qrels+'\nreset 0 blog 3'})
  close(confirmed.rows.find(x=>x.id==='reset').delta,entry.simulated)
  assert.equal(confirmed.review.total,0)
  assert.equal(old.decision,'REVIEW')
  assert.equal(confirmed.decision,'WITHIN BUDGET')
})

test('one shared document, explicit zeros, ties and a zero ideal',()=>{
  const a='q Q0 x 1 1 s\nq Q0 y 2 1 s'
  const b='q Q0 x 1 1 t\nq Q0 z 2 0 t'
  const r=compareRuns('q 0 y 0',a,b,1)
  assert.equal(r.review.grade,1)
  assert.equal(r.review.total,1)
  assert.deepEqual(r.review.items[0],{id:'q',doc:'x',observed:0,simulated:0.5,change:0.5})
})

test('recompute each missing grade from scratch across random tied runs',()=>{
  let seed=123
  const random=n=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)%n)
  const run=()=>Array.from({length:9},(_,i)=>'q Q0 d'+i+' '+(i+1)+' '+random(5)+' s').join('\n')
  let count=0
  for(let n=0;n<100;n++){
    const qrels='q 0 d0 3\nq 0 d1 2\nq 0 d2 0'
    const a=run(), b=run(), k=1+random(9)
    const {review}=compareRuns(qrels,a,b,k)
    let previous=Infinity
    for(const entry of review.items){
      const truth=compareRuns(qrels+'\nq 0 '+entry.doc+' 3',a,b,k).pairs[0]
      close(entry.simulated,truth.candidate-truth.base)
      assert.ok(Math.abs(entry.change)<=previous)
      previous=Math.abs(entry.change)
      count++
    }
  }
  assert.ok(count>400)
  console.log('Independent regrades:',count)
})

test('retain the strongest late item across queue compaction and reverse order',()=>{
  const rows=Array.from({length:2000},(_,i)=>'q Q0 doc'+i+' '+(i+1)+' 1 s')
  const a='q Q0 known 1 3 a'
  const score=lines=>compareRuns('q 0 known 1',a,lines.join('\n'),2).review
  rows.push('q Q0 winner 1 2 s')
  const q=score(rows)
  assert.equal(q.total,2001)
  assert.equal(q.items.length,100)
  assert.equal(q.items[0].doc,'winner')
  assert.deepEqual(score(rows.reverse()),q)
})
