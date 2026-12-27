import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {spawnSync} from 'node:child_process'
import {writeFileSync, mkdtempSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {auditRuns, example} from './retrieval.mjs'
import {handle} from './handler.mjs'

const [qrels,baseline,candidate]=example
const input={qrels,baseline,candidate,k:2}
test('the expected score can pass or fail while the ordering remains decisive',()=>{
  const r=auditRuns(input)
  assert.equal(r.expectedDecision,'WITHIN BUDGET')
  assert.equal(r.decision,'REVIEW')
  assert.equal(r.tiePolicy.sensitive[0].id,'reset')
  const tighter=auditRuns({...input,threshold:0.08})
  assert.equal(tighter.expectedDecision,'HOLD')
  assert.equal(tighter.decision,'REVIEW')
  assert.equal(auditRuns({...input,budget:1}).decision,'WITHIN BUDGET')
})

test('all 16 independent cutoff orders agree with the loss-count bounds',()=>{
  const qrels=['a','b','c'].map(id=>id+' 0 hit 1').join('\n')
  function run(left,right,fixed){
    const rows=[]
    for(const [id,v] of [['a',left],['b',right],['c',fixed]]){
      rows.push(id+' Q0 hit 1 '+v+' system',id+' Q0 miss 2 0 system')
    }
    return rows.join('\n')
  }
  const r=auditRuns({qrels,baseline:run(0,0,1),candidate:run(0,0,-1),k:1,threshold:1})
  const counts=[]
  for(let i=0;i<16;i++){
    const bit=n=>i&(1<<n)?1:-1
    const result=auditRuns({qrels,baseline:run(bit(0),bit(1),1),
      candidate:run(bit(2),bit(3),-1),k:1,threshold:1})
    counts.push(result.severe)
  }
  assert.deepEqual([Math.min(...counts),Math.max(...counts)],[1,3])
  assert.equal(r.tiePolicy.guaranteed,Math.min(...counts))
  assert.equal(r.tiePolicy.possible,Math.max(...counts))
  assert.equal(r.decision,'HOLD')
})

test('raw HTTP recalculates evidence and ignores a client-supplied verdict',async t=>{
  const server=createServer(handle).listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.closeAllConnections();server.close()})
  const send=body=>fetch('http://127.0.0.1:'+server.address().port+'/runs',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
  const result=await send({...input,tiePolicy:{verdict:'WITHIN BUDGET'}})
  assert.equal(result.status,200)
  assert.deepEqual(await result.json(),auditRuns(input))
  for(const bad of [{}, {...input,k:0}, {...input,baseline:''}, {...input,budget:-1}])
    assert.equal((await send(bad)).status,400)
})

test('CLI distinguishes pass, hold, review and invalid input',t=>{
  const dir=mkdtempSync(join(tmpdir(),'raw-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const files=example.map((s,i)=>{
    const path=join(dir,String(i))
    writeFileSync(path,s)
    return path
  })
  const run=(...args)=>spawnSync(process.execPath,['runs.mjs',...args],{encoding:'utf8'})
  assert.equal(run('--example').status,3)
  assert.equal(run(...files,'2','0.1','1').status,0)
  assert.equal(run(...files,'0').status,2)
  writeFileSync(files[2],candidate.replace('blog 3 8','blog 3 10'))
  assert.equal(run(...files,'1').status,1)
})
