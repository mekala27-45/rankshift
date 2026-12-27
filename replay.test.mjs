import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {example,auditRuns,packReplay,readReplay} from './retrieval.mjs'

const [qrels,baseline,candidate]=example
const source={qrels,baseline,candidate,k:2,threshold:0.1,budget:0}
const encode=x=>new TextEncoder().encode(JSON.stringify(x))

test('replay rebuilds every field, including uncertainty and inventory provenance',()=>{
  for(const inventory of [undefined,[['reset','refund'],['export']]]){
    for(const budget of [0,1])for(const threshold of [0.01,0.1,0.5]){
      const args={...source,threshold,budget,inventory}
      const {input,report}=readReplay(packReplay(args))
      assert.deepEqual(report,auditRuns(args))
      assert.equal(report.inventorySource,inventory?'external':'judgments')
      assert.equal('decision' in input,false)
    }
  }
})

test('replay rejects stale report fields, schema drift, incomplete groups and broken policy',()=>{
  const {input}=readReplay(packReplay(source))
  for(const changes of [{format:'rankshift/runs-v2'},{groups:undefined},{groups:[]},
    {groups:[['reset']]},{decision:'WITHIN BUDGET'},{budget:-1},{threshold:null},{k:1.5},
    {candidate:'bad'},{qrels:undefined},{baseline:42}]){
    assert.throws(()=>readReplay(encode({...input,...changes})))
  }
  assert.throws(()=>readReplay(new Uint8Array([255])),/UTF-8/)
  assert.throws(()=>packReplay({...source,baseline:baseline+' '.repeat(2000000)}),/2 MB/)
})

test('CLI example replay yields byte-identical output and the same release exit',t=>{
  const dir=mkdtempSync(join(tmpdir(),'replay-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file=join(dir,'audit.json')
  const run=(...args)=>spawnSync(process.execPath,['runs.mjs',...args],{encoding:'utf8'})
  const pack=run('--example-replay')
  assert.equal(pack.status,0)
  writeFileSync(file,pack.stdout)
  const replay=run('--replay',file)
  assert.equal(replay.status,3)
  assert.equal(replay.stdout,run('--example').stdout)
  writeFileSync(file,replay.stdout)
  const invalid=run('--replay',file)
  assert.equal(invalid.status,2)
  assert.equal(invalid.stdout,'')
})
