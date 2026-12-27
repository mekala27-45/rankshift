import {handle} from './handler.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {Readable} from 'node:stream'

async function request(body, type='application/json', path='/audit', method='POST'){
  const req = Object.assign(Readable.from([Buffer.from(body)]), {url:path, method, headers:{'content-type':type}})
  const res = {status:200, setHeader(){}, writeHead(status){this.status=status;return this}, end(data){this.data=data}}
  await handle(req,res)
  return res
}
test('API checks content type, size, JSON and pairing', async()=>{
  assert.equal((await request('{}','text/plain')).status,415)
  assert.equal((await request('x'.repeat(2000001))).status,413)
  for(const s of ['{','{}','{"pairs":[{"id":"1","base":1}]}']) assert.equal((await request(s)).status,400)
})
test('API applies caller policy and serves only dashboard assets', async()=>{
  const result=await request(JSON.stringify({pairs:[{id:'x',base:1,candidate:0}],budget:1}))
  assert.equal(JSON.parse(result.data).decision,'WITHIN BUDGET')
  for(const url of ['/','/audit.mjs','/sample.json','/../server.mjs']){
    const response=await request('','',url,'GET')
    assert.equal(response.status,url.startsWith('/..')?404:200)
  }
})

test('POST /runs checks the frozen population before returning a report',async()=>{
  const {example:[qrels,baseline,candidate]}=await import('./retrieval.mjs')
  const post=inventory=>request(JSON.stringify({qrels,baseline,candidate,inventory}),'application/json','/runs')
  const groups=[['reset','refund'],['export']]
  const ok=await post(groups)
  assert.equal(ok.status,200)
  assert.deepEqual(JSON.parse(ok.data).coverage,{queries:3,groups:2})
  assert.equal((await post([...groups,['lost']])).status,400)
  assert.equal((await post(null)).status,400)
})
