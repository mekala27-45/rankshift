import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync, readFileSync, writeFileSync, rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {auditRuns, example} from './retrieval.mjs'

const [qrels,baseline,candidate]=example
const input={qrels,baseline,candidate,k:2}
const inventory=[['reset','refund'],['export']]

test('an external inventory catches omissions shared by all three inputs',()=>{
  for(const id of inventory.flat()){
    const reduced=example.map(s=>s.split('\n').filter(line=>!line.startsWith(id+' ')).join('\n'))
    const [qrels,baseline,candidate]=reduced
    const partial={qrels,baseline,candidate,k:2}
    const unchecked=auditRuns(partial)
    assert.equal(unchecked.total,2)
    assert.equal(unchecked.coverage,null)
    assert.equal(unchecked.inventorySource,'judgments')
    assert.throws(()=>auditRuns({...partial,inventory}),/1 missing, 0 unexpected/)
  }
})

test('sampling follows frozen groups regardless of group or member order',()=>{
  const report=auditRuns({...input,inventory})
  assert.deepEqual(report.coverage,{queries:3,groups:2})
  assert.equal(report.inventorySource,'external')
  assert.equal(report.groups,2)
  assert.deepEqual(Object.fromEntries(report.rows.map(r=>[r.id,r.group])),{export:'export',refund:'refund',reset:'refund'})
  assert.deepEqual(report,auditRuns({...input,inventory:[['export'],['refund','reset']]}))
  const singleton=auditRuns(input)
  assert.equal(report.change,singleton.change)
  assert.notDeepEqual(report.interval,singleton.interval)
})

test('invalid inventory never falls back to the observed IDs',()=>{
  for(const inventory of [null,{},[],[[]],['refund'],[['reset','refund'],['export','reset']]])
    assert.throws(()=>auditRuns({...input,inventory}),/inventory/i)
  assert.throws(()=>auditRuns({...input,inventory:[['export','refund','wrong']]}),/1 missing, 1 unexpected/)
})

test('CLI rejects a mismatched inventory without emitting a decision',t=>{
  const dir=mkdtempSync(join(tmpdir(),'rankshift-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const files=example.map((s,i)=>{
    const path=join(dir,String(i))
    writeFileSync(path,s)
    return path
  })
  const path=join(dir,'groups.json')
  const run=groups=>{
    writeFileSync(path,JSON.stringify(groups))
    return spawnSync(process.execPath,['runs.mjs',...files,'2','0.1','0',path],{encoding:'utf8'})
  }
  const ok=run(inventory)
  assert.equal(ok.status,3)
  assert.equal(JSON.parse(ok.stdout).groups,2)
  const bad=run([...inventory,['lost']])
  assert.equal(bad.status,2)
  assert.equal(bad.stdout,'')
  assert.match(bad.stderr,/1 missing/)
})

test('leave-one-out stress on the sample inventory with synthetic perfect rankings',()=>{
  const inventory=JSON.parse(readFileSync(new URL('./inventory.json',import.meta.url)))
  const ids=inventory.flat()
  assert.equal(ids.length,300)
  for(const omitted of ids){
    const remain=ids.filter(id=>id!==omitted)
    const qrels=remain.map(id=>id+' 0 a 1').join('\n')
    const baseline=remain.map(id=>id+' Q0 a 1 1 base').join('\n')
    const input={qrels,baseline,candidate:baseline,k:1}
    assert.equal(auditRuns(input).decision,'WITHIN BUDGET')
    assert.throws(()=>auditRuns({...input,inventory}),/1 missing, 0 unexpected/)
  }
})
