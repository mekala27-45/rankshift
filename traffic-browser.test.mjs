import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {execFile, spawnSync} from 'node:child_process'
import {promisify} from 'node:util'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {handle} from './handler.mjs'

const chrome=process.env.CHROME || 'google-chrome'
const available=spawnSync(chrome,['--version']).status===0

function exercise(){
  const doc=document.querySelector('iframe').contentDocument
  const get=id=>doc.getElementById(id)
  const check=(condition,msg)=>{if(!condition)throw Error(msg)}
  let attempts=0
  const timer=setInterval(async()=>{
    if(!get('estimate')?.textContent && ++attempts<100)return
    clearInterval(timer)
    const status=document.querySelector('output')
    try{
      check(get('estimate').textContent.includes('-0.0013'),'initial change')
      check(doc.documentElement.scrollWidth<=doc.documentElement.clientWidth,'page overflow')
      get('swaps').open=true
      check(get('swapTitle').textContent.includes('0.0019'),'sample estimate')
      check(get('distribution').children.length===24,'distribution length')
      get('bin').value=23
      get('bin').dispatchEvent(new Event('input'))
      check(get('distribution').lastChild.classList.contains('current'),'selected range')
      check(get('swapReadout').textContent.includes('at least as extreme'),'range summary')
      check(doc.documentElement.scrollWidth<=doc.documentElement.clientWidth,'swap overflow')
      get('observed').click()
      check(get('estimate').textContent.includes('+0.0151'),'observed')
      get('cross').click()
      check(get('shift').value==='2.7','crossing')
      check(get('transfers').children.length>0,'no witness')
      get('shift').value='50'
      get('shift').dispatchEvent(new Event('input'))
      check(get('estimate').textContent.includes('-0.0135'),'saturation')
      check(get('decision').textContent.includes('HOLD'),'policy changed')
      check(get('source').textContent.includes('inventory matched'),'sample coverage')
      get('budget').value=8
      get('budget').onchange()
      get('influence').open=true
      check(get('impactTitle').textContent.includes('9 of 247'),'group sensitivity')
      check(get('omitted').textContent.includes('WITHIN BUDGET'),'first flip')
      get('prevGroup').click()
      check(get('omitted').textContent.includes('247 / 247'),'group wrap')
      get('nextGroup').click()
      check(get('omitted').textContent.startsWith('1 / 247'),'next group')
      check(get('decision').textContent.includes('HOLD'),'diagnostic changed verdict')
      check(doc.documentElement.scrollWidth<=doc.documentElement.clientWidth,'group overflow')
      get('budget').value=0
      get('budget').onchange()
      const uploadBytes=arrayBuffer=>get('file').onchange({target:{files:[{size:100,arrayBuffer}]}})
      const upload=text=>uploadBytes(async()=>new TextEncoder().encode(await text()).buffer)
      let finish
      const old=new Promise(resolve=>{finish=resolve})
      const pending=upload(()=>old)
      check(get('save').disabled,'pending export')
      check(get('influence').hidden,'stale group report')
      check(get('swaps').hidden,'stale distribution')
      const broken=new TextEncoder().encode('[{"id":"X","base":1,"candidate":1}]')
      broken[broken.indexOf(88)]=255
      await uploadBytes(async()=>broken.buffer)
      check(get('error').textContent.includes('UTF-8')&&get('save').disabled,'bad UTF-8')
      await upload(()=>'{')
      check(get('save').disabled,'invalid export')
      get('budget').onchange()
      check(get('decision').textContent==='NO DECISION','stale verdict')
      const pairs=[{id:'fresh',base:0,candidate:1}]
      await upload(()=>JSON.stringify({pairs,inventory:[['fresh','missing']]}))
      check(get('error').textContent.includes('1 missing'),'lost inventory error')
      await upload(()=>JSON.stringify(pairs))
      check(get('influence').hidden,'single group')
      check(get('swapTitle').textContent.includes('exact two-sided p = 1'),'single group p')
      finish('[]')
      await pending
      await new Promise(resolve=>setTimeout(resolve,10))
      check(get('source').textContent.includes('inventory unchecked'),'unverified coverage')
      check(!get('save').disabled&&get('decision').textContent.includes('WITHIN BUDGET'),'recovery')
      get('raw').open=true
      get('scoreRuns').click()
      await new Promise(resolve=>setTimeout(resolve,10))
      check(get('source').textContent.includes('nDCG@2'),'raw scoring')
      check(get('bounds').textContent.includes('0.8262 to 1.0000'),'tie bounds')
      check(doc.documentElement.scrollWidth<=doc.documentElement.clientWidth,'editor overflow')
      check(get('decision').textContent.includes('REVIEW'),'tie-sensitive decision')
      get('filter').selectedIndex=2
      get('filter').onchange()
      get('tiePolicy').querySelector('button').click()
      check(get('inspect').textContent==='Query reset','uncertain query navigation')
      get('budget').value=1
      get('budget').onchange()
      check(get('decision').textContent.includes('WITHIN BUDGET'),'tie budget')
      check(get('pairName').textContent.includes('document blog'),'review identity')
      check(get('simulated').textContent==='+0.1290','regrade simulation')
      get('stage').click()
      check(get('draftStatus').textContent.includes('nonnegative'),'empty grade')
      get('grade').value=3
      get('stage').click()
      check(get('judged').value.endsWith('reset 0 blog 3'),'draft grade')
      get('stage').click()
      check(get('draftStatus').textContent.includes('Draft changed'),'duplicate draft')
      get('scoreRuns').click()
      await new Promise(resolve=>setTimeout(resolve,10))
      check(get('reviewBody').hidden,'queue not cleared')
      get('after').value='bad run'
      get('scoreRuns').click()
      check(get('save').disabled,'invalid run allowed export')
      check(get('tiePolicy').hidden,'stale tie policy')
      get('restoreRuns').click()
      get('scoreRuns').click()
      await new Promise(resolve=>setTimeout(resolve,10))
      check(!get('save').disabled,'failed to recover raw runs')
      get('cutoff').value=1
      get('budget').value=0
      get('judged').value='q 0 hit 1'
      get('before').value='q Q0 hit 1 1 a'
      get('after').value='q Q0 hit 1 0.30000000000000001 b\nq Q0 miss 2 .3 b'
      get('scoreRuns').click()
      await new Promise(resolve=>setTimeout(resolve,10))
      check(get('decision').textContent.includes('WITHIN BUDGET'),'false decimal tie')
      get('tiePolicy').querySelector('button').click()
      check(get('bounds').textContent.includes('preserved 1 distinction'),'rounding evidence')
      check(get('source').textContent.includes('inventory unchecked'),'inferred coverage')
      get('restoreRuns').click()
      get('rawInventory').value='[["reset","refund"],["export"],["absent"]]'
      get('scoreRuns').click()
      check(get('save').disabled,'missing query allowed export')
      get('rawInventory').value='[["reset","refund"],["export"]]'
      get('scoreRuns').click()
      await new Promise(resolve=>setTimeout(resolve,10))
      check(get('source').textContent.includes('inventory matched · 2 groups'),'group count')
      check(!get('save').disabled,'inventory recovery')
      get('rawInventory').value='null'
      get('grade').value=2
      get('stage').click()
      check(get('draftStatus').textContent.includes('Draft changed'),'changed groups')
      get('scoreRuns').click()
      check(get('save').disabled,'null inventory')
      get('restoreRuns').click()
      check(get('rawInventory').value==='','reset groups')
      const encode=value=>new TextEncoder().encode(JSON.stringify(value)).buffer
      const openReplay=arrayBuffer=>get('replayFile').onchange({target:{files:[{size:500,arrayBuffer}]}})
      const input={format:'rankshift/runs-v1',qrels:'a 0 hit 1',baseline:'a Q0 hit 1 1 a',
        candidate:'a Q0 miss 1 1 b',groups:[['a']],k:1,threshold:0.25,budget:0}
      await openReplay(async()=>encode(input))
      check(get('decision').textContent.includes('HOLD'),'replay verdict')
      check(get('limit').valueAsNumber===0.25&&!get('pack').disabled,'replay policy')
      check(doc.documentElement.scrollWidth<=doc.documentElement.clientWidth,'replay overflow')
      const win=doc.defaultView
      let saved
      win.URL.createObjectURL=blob=>{saved=blob;return 'blob:test'}
      win.HTMLAnchorElement.prototype.click=()=>{}
      get('pack').click()
      check(saved&&saved.size===encode(input).byteLength,'replay download')
      get('before').value='edited'
      get('before').dispatchEvent(new Event('input'))
      check(get('pack').disabled,'stale replay export')
      await openReplay(async()=>encode({...input,decision:'PASS'}))
      check(get('save').disabled&&get('before').value==='edited','invalid replay changed draft')
      let complete
      const delayed=openReplay(()=>new Promise(resolve=>{complete=resolve}))
      get('before').value='newer edit'
      complete(encode(input))
      await delayed
      check(get('before').value==='newer edit'&&get('error').textContent.includes('Draft changed'),'replay race')
      await openReplay(async()=>encode(input))
      check(!get('pack').disabled,'replay recovery')
      status.textContent='passed'
    }catch(error){status.textContent=error.message}
  },25)
}

for(const width of [360,1280]){
  test('traffic controls at '+width+'px',{skip:!available&&!process.env.GITHUB_ACTIONS},async t=>{
    const profile=await mkdtemp(join(tmpdir(),'rankshift-'))
    const server=createServer((req,res)=>{
      if(req.url!=='/test')return handle(req,res)
      res.setHeader('Content-Type','text/html; charset=utf-8')
      res.end('<output>waiting</output><iframe width="'+width+'" height="1200" src="/"></iframe>'+
        '<script>window.onload='+exercise.toString()+'</script>')
    })
    t.after(async()=>{
      server.closeAllConnections()
      server.close()
      await rm(profile,{recursive:true,force:true,maxRetries:4})
    })
    server.listen(0,'127.0.0.1')
    await once(server,'listening')
    const {stdout}=await promisify(execFile)(chrome,['--headless','--disable-gpu',
      '--user-data-dir='+profile,'--virtual-time-budget=5000','--dump-dom',
      'http://127.0.0.1:'+server.address().port+'/test'],{timeout:30000})
    assert.match(stdout,/<output>passed<\/output>/)
  })
}
