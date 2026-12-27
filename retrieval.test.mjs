import test from 'node:test'
import assert from 'node:assert/strict'
import {compareRuns, example} from './retrieval.mjs'
import {audit} from './audit.mjs'

const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-12,x+' vs '+y)
const run=scores=>scores.map((x,i)=>'q Q0 d'+i+' '+(i+1)+' '+x+' model').join('\n')
const labels=grades=>grades.map((x,i)=>'q 0 d'+i+' '+x).join('\n')
test('the help-center example connects raw scores to a release decision',()=>{
  const r=compareRuns(...example,2)
  const report=audit(r.pairs,0.08,0,r.inventory)
  assert.equal(report.decision,'HOLD')
  assert.equal(report.losses,1)
  assert.equal(report.rows[0].id,'reset')
  close(report.rows[0].candidate,0.91311732856428)
  assert.equal(r.evidence[2].candidate.unjudged,0.5)
  const reversed=example.map(x=>x.split('\n').reverse().join('\r\n'))
  assert.deepEqual(compareRuns(...reversed,2),r)
})

function* permutations(a){
  if(!a.length)yield []
  for(const [i,v] of a.entries()){
    for(const rest of permutations(a.filter((_,j)=>i!==j)))yield [v,...rest]
  }
}
test('exact tie bounds match exhaustive enumeration at every cutoff',()=>{
  const grades=[0,4,1,2,3,1]
  const tied=run([1,1,1,1,1,1])
  const dcg=a=>a.reduce((s,g,i)=>s+g/Math.log2(i+2),0)
  for(let k=1;k<=6;k++){
    const ideal=dcg([...grades].sort((a,b)=>b-a).slice(0,k))
    const scores=Array.from(permutations(grades),a=>dcg(a.slice(0,k))/ideal)
    const result=compareRuns(labels(grades),tied,tied,k).evidence[0].base
    close(result.score,scores.reduce((s,v)=>s+v,0)/scores.length)
    close(result.low,Math.min(...scores))
    close(result.high,Math.max(...scores))
  }
})
test('score order overrides supplied rank, and omitted relevant documents reduce credit',()=>{
  const r=compareRuns(labels([1,3]),run([-1,2]),run([1]),1)
  close(r.pairs[0].base,1)
  close(r.pairs[0].candidate,1/3)
  assert.equal(compareRuns(labels([0]),run([0]),run([1])).pairs[0].base,0)
})
test('reject ambiguous inputs before scoring',()=>{
  const [q,a,b]=example
  for(const bad of ['',a+'\n'+a,a.replace(' base',' another'),a.replace('9 base','NaN base'),
    a.replace('9 base','1e999 base'),a.replace('9 base','0xff base'),a.replace(' 1 ',' -1 '),
    a.replace('export','missing'),a.split('\n').slice(1,3).join('\n'),'x'.repeat(2000001)])
    assert.throws(()=>compareRuns(q,bad,b))
  for(const bad of [q+'\n'+q,q.replace('guide 3','guide -1'),q.replace('guide 3','guide 1.1')])
    assert.throws(()=>compareRuns(bad,a,b))
  for(const k of [0,1001,2.5,NaN])assert.throws(()=>compareRuns(q,a,b,k))
})
test('a 10,000-document tie at rank one includes all tied documents',()=>{
  const text=run(Array(10000).fill(2))
  const result=compareRuns(labels([1]),text,text,1).evidence[0].base
  close(result.score,0.0001)
  assert.deepEqual([result.low,result.high],[0,1])
})
