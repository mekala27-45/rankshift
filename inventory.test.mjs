import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Readable} from 'node:stream'
import {audit} from './audit.mjs'
import {handle} from './handler.mjs'

const read = name => JSON.parse(readFileSync(new URL(name,import.meta.url)))
const rows = read('sample.json'), inventory = read('inventory.json')
const partial = rows.filter(r=>r.id!=='729')

test('dropping one loss changes a release decision without a frozen inventory',()=>{
  assert.equal(audit(rows,0.1,8,inventory).decision,'HOLD')
  const result=audit(partial,0.1,8)
  assert.equal(result.decision,'WITHIN BUDGET')
  assert.equal(result.coverage,null)
  assert.throws(()=>audit(partial,0.1,8,inventory),/1 missing, 0 unexpected/)
  assert.throws(()=>audit([...partial,{id:'replacement',base:0,candidate:1}],0.1,8,inventory),
    /1 missing, 1 unexpected/)
})

test('check every single deletion against the fixed inventory',()=>{
  for(let i=0;i<rows.length;i++)
    assert.throws(()=>audit(rows.filter((_,j)=>i!==j),0.1,8,inventory),/1 missing/)
})

test('match partitions independent of labels, order or special property names',()=>{
  const pair=(id,group)=>({id,group,base:0,candidate:1})
  const sample=[pair('a','__proto__'),pair('b','__proto__'),pair('c','constructor')]
  const run=groups=>audit(sample,0.1,0,groups)
  assert.deepEqual(run([['c'],['b','a']]).coverage,{queries:3,groups:2})
  assert.throws(()=>run([['a','b','c']]),/split/)
  assert.throws(()=>run([['a'],['b'],['c']]),/merged/)
  for(const bad of [null,{},[],[[]],[['a'],['a']],[[' a']],[['']],[['a'.repeat(129)]],[[3]],Array(10001).fill(['x'])])
    assert.throws(()=>run(bad),/inventory/i)
})

test('CLI fails closed with no output on inventory mismatch',t=>{
  const dir=mkdtempSync(join(tmpdir(),'rank-'))
  t.after(()=>rmSync(dir,{force:true,recursive:true}))
  const path=join(dir,'pairs.json')
  writeFileSync(path,JSON.stringify(partial))
  const run=file=>spawnSync(process.execPath,['cli.mjs',file,'0.10','9','inventory.json'],{encoding:'utf8'})
  const result=run(path)
  assert.equal(result.status,2)
  assert.equal(result.stdout,'')
  assert.match(result.stderr,/1 missing/)
  assert.equal(run('sample.json').status,0)
})

test('HTTP rejects incomplete runs and returns verified counts for complete ones',async()=>{
  for(const pairs of [rows,partial]){
    const body=Buffer.from(JSON.stringify({pairs,inventory}))
    const req=Object.assign(Readable.from([body]),{method:'POST',url:'/audit',headers:{'content-type':'application/json'}})
    const res={status:200,setHeader(){},writeHead(n){this.status=n;return this},end(v){this.body=v}}
    await handle(req,res)
    assert.equal(res.status,pairs===rows?200:400)
    if(res.status===200)assert.deepEqual(JSON.parse(res.body).coverage,{queries:300,groups:247})
  }
})
