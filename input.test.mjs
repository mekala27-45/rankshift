import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Readable} from 'node:stream'
import {audit} from './audit.mjs'
import {handle} from './handler.mjs'
import {parseJSON} from './input.mjs'

async function post(chunks, url='/audit'){
  const req=Object.assign(Readable.from(chunks),{
    method:'POST',headers:{'content-type':'application/json'},url
  })
  const res={status:200,setHeader(){},writeHead(n){this.status=n;return this},end(data){this.data=data}}
  await handle(req,res)
  return res
}

test('128 distinct malformed ID pairs no longer appear to match',async()=>{
  for(let b=128;b<=255;b++){
    const buf=Buffer.from('{"pairs":[{"id":"X","base":1,"candidate":1}],"inventory":[["Y"]]}')
    buf[buf.indexOf('X')]=b
    buf[buf.indexOf('Y')]=b===255?254:255
    const legacy=JSON.parse(buf.toString('utf8'))
    assert.equal(audit(legacy.pairs,0.1,0,legacy.inventory).coverage.queries,1)
    const result=await post([buf])
    assert.equal(result.status,400)
    assert.doesNotMatch(result.data,/decision/)
  }
})

test('valid Unicode including a literal replacement character survives every byte split',async()=>{
  const id='音🧭�'
  const buf=Buffer.from(JSON.stringify({pairs:[{id,base:1,candidate:1}],inventory:[[id]]}))
  for(let i=1;i<buf.length;i++){
    const res=await post([buf.subarray(0,i),buf.subarray(i)])
    assert.equal(res.status,200)
    assert.equal(JSON.parse(res.data).rows[0].id,id)
  }
})

test('JSON escapes cannot introduce isolated surrogate IDs or raw document names',async()=>{
  const id=String.fromCharCode(0xd800)
  const buf=Buffer.from(JSON.stringify({pairs:[{id,base:0,candidate:0}]}))
  assert.equal((await post([buf])).status,400)
  const run='q Q0 '+id+' 1 1 x'
  const body=JSON.stringify({baseline:run,candidate:run,qrels:'q 0 '+id+' 1'})
  assert.equal((await post([Buffer.from(body)],'/runs')).status,400)
  assert.throws(()=>parseJSON(Buffer.from('{"private-fragment":wrong}')), /^Error: Expected valid JSON$/)
})

test('both command lines reject corrupt input and enforce byte limits before scoring',t=>{
  const dir=mkdtempSync(join(tmpdir(),'rank-input-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const path=join(dir,'input')
  const run=(...args)=>spawnSync(process.execPath,args,{encoding:'utf8'})
  const text='[{"id":"a","base":1,"candidate":1}]'
  writeFileSync(path,text.padEnd(2000000))
  assert.equal(run('cli.mjs',path).status,0)
  writeFileSync(path,text.padEnd(2000001))
  assert.equal(run('cli.mjs',path).status,2)
  writeFileSync(path,Buffer.from([0xff]))
  for(const result of [run('cli.mjs',path),run('runs.mjs',path,path,path)]){
    assert.equal(result.status,2)
    assert.equal(result.stdout,'')
    assert.match(result.stderr,/UTF-8/)
  }
})
