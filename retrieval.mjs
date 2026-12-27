import {wellFormed, parseJSON} from './input.mjs'
import {audit, inventoryIndex, isSevere, leaveOneOut} from './audit.mjs'

// A run score is an ordering key. Preserve its decimal digits even if two
// different values round to the same binary64 number. Never expand exponents.
function scoreKey(text, fail) {
  if (text.length > 128) fail('score exceeds 128 characters')
  const parts = /^([+-]?)(\d+(?:\.\d*)?|\.\d+)(?:e([+-]?\d+))?$/i.exec(text)
  if (!parts || !Number.isFinite(Number(text))) fail('invalid score')
  const exponent = Number(parts[3] ?? 0)
  if (Math.abs(exponent) > 10000) fail('score exponent out of range')
  const [whole, fraction=''] = parts[2].split('.')
  const digits = (whole + fraction).replace(/^0+/, '')
  if (!digits) return {sign:0, power:0, digits:'', rounded:0}
  return {
    sign:parts[1] === '-' ? -1 : 1,
    power:digits.length - fraction.length + exponent,
    digits:digits.replace(/0+$/, ''),
    rounded:Number(text)
  }
}

function compareScores(a, b) {
  if (a.sign !== b.sign) return a.sign - b.sign
  if (a.power !== b.power) return a.sign * (a.power - b.power)
  // After removing trailing zeros, the shorter of two prefixes is smaller.
  if (a.digits === b.digits) return 0
  return a.digits < b.digits ? -a.sign : a.sign
}

// Restricted TREC text format. Scores order the run. Ranks are metadata.
function parse(text, name, judgments=false) {
  if (typeof text!=='string' || text.length>2000000 || new TextEncoder().encode(text).length>2000000)
    throw Error(name+' must be text up to 2 MB')
  if(!wellFormed(text))throw Error(name+' contains invalid Unicode')
  const queries=new Map()
  let tag, count=0
  for(const [index,raw] of text.split(/\r?\n/).entries()){
    const line=raw.trim()
    if(!line) continue
    const fields=line.split(/\s+/)
    const [id,,doc,rank,score,run]=fields
    const fail=message=>{throw Error(name+' line '+(index+1)+': '+message)}
    if(fields.length!==(judgments?4:6)||id.length>128||doc.length>128)
      fail('invalid columns or identifier length')
    if(++count>100000)fail('too many rows')
    let value
    if(judgments){
      if(!/^\d+$/.test(rank)||!Number.isSafeInteger(+rank))fail('expected a nonnegative grade')
      value=+rank
    }else{
      if(!/^\d+$/.test(rank)||!Number.isSafeInteger(+rank)||+rank<0)fail('invalid rank')
      value=scoreKey(score, fail)
      if(tag!==undefined&&tag!==run)fail('multiple run tags')
      tag=run
    }
    if(!queries.has(id))queries.set(id,new Map())
    const docs=queries.get(id)
    if(docs.has(doc))fail('duplicate query and document')
    docs.set(doc,value)
  }
  if(!queries.size||queries.size>10000)throw Error(name+' needs 1 to 10,000 queries')
  return queries
}

const discount=i=>1/Math.log2(i+2)
// A missing document in a tie gets the average discount across all its
// possible positions, including zero for positions outside k.
function addExposure(sorted,start,end,weight,labels,missing,side){
  for(let i=start;i<end;i++){
    const doc=sorted[i][0]
    if(labels.has(doc))continue
    if(!missing.has(doc))missing.set(doc,{base:0,candidate:0})
    missing.get(doc)[side]=weight/(end-start)
  }
}

function orderImpact(a,b){
  const delta=Math.abs(b.change)-Math.abs(a.change)
  if(delta)return delta
  if(a.id!==b.id)return a.id<b.id?-1:1
  return a.doc===b.doc?0:a.doc<b.doc?-1:1
}

function rankMissing(queue,missing,id,grades,k,ideal,base,candidate){
  if(!missing.size)return
  // Simulate one extra top-grade judgment. The new ideal is common to
  // every document in this query. Reuse it instead of sorting per document.
  const grade=queue.grade
  const newIdeal=[grade,...grades.slice(0,k-1)].reduce((s,g,i)=>s+g*discount(i),0)
  const observed=candidate.score-base.score
  for(const [doc,weights] of missing){
    const simulatedBase=Math.min(1,(base.score*ideal+grade*weights.base)/newIdeal)
    const simulatedCandidate=Math.min(1,(candidate.score*ideal+grade*weights.candidate)/newIdeal)
    const simulated=simulatedCandidate-simulatedBase
    queue.total++
    queue.items.push({id,doc,observed,simulated,change:simulated-observed})
    // Keep the export bounded even if an entire large run ties at rank one.
    if(queue.items.length===1000){
      queue.items.sort(orderImpact)
      queue.items.length=100
    }
  }
}

function evaluate(run,labels,k,ideal,missing,side){
  const sorted=[...run].sort((a,b)=>compareScores(b[1],a[1]))
  // Count distinct score boundaries lost to rounding within this query.
  let collapsedBoundaries=0
  for(let i=1;i<sorted.length;i++){
    const prev=sorted[i-1][1], next=sorted[i][1]
    if(prev.rounded===next.rounded && compareScores(prev,next)!==0)collapsedBoundaries++
  }
  let expected=0, low=0, high=0, unjudged=0, tiedSlots=0
  for(let start=0,end;start<sorted.length&&start<k;start=end){
    end=start+1
    while(end<sorted.length&&compareScores(sorted[end][1],sorted[start][1])===0)end++
    // Include the entire tie even if the cutoff splits it.
    const gains=sorted.slice(start,end).map(([doc])=>labels.get(doc)??0).sort((a,b)=>a-b)
    const mean=gains.reduce((sum,x)=>sum+x,0)/gains.length
    const slots=Math.min(end,k)-start
    if(gains.length>1)tiedSlots+=slots
    let unknown=0
    for(let j=start;j<end;j++)if(!labels.has(sorted[j][0]))unknown++
    unjudged+=slots*unknown/gains.length
    let weightSum=0
    for(let i=0;i<slots;i++){
      const weight=discount(start+i)
      weightSum+=weight
      expected+=mean*weight
      low+=gains[i]*weight
      high+=gains[gains.length-1-i]*weight
    }
    if(unknown)addExposure(sorted,start,end,weightSum,labels,missing,side)
  }
  const normalize=x=>ideal?Math.min(1,x/ideal):0
  return {score:normalize(expected),low:normalize(low),high:normalize(high),unjudged,tiedSlots,collapsedBoundaries}
}

export function compareRuns(qrels,baseline,candidate,k=10,frozen){
  if(!Number.isInteger(k)||k<1||k>1000)throw Error('Cutoff must be an integer from 1 to 1000')
  const labels=parse(qrels,'Judgments',true)
  const a=parse(baseline,'Baseline'), b=parse(candidate,'Candidate')
  for(const run of [a,b]){
    if(run.size!==labels.size||[...labels.keys()].some(id=>!run.has(id)))
      throw Error('Each run must contain exactly the judged queries')
  }
  const expected=frozen===undefined?null:inventoryIndex(frozen)
  if(expected){
    const missing=[...expected.keys()].filter(id=>!labels.has(id)).length
    const extra=labels.size-expected.size+missing
    if(missing||extra)throw Error('Inventory mismatch: '+missing+' missing, '+extra+' unexpected')
  }
  // Stable representatives keep exported group IDs independent of input order.
  const representatives=frozen?.map(ids=>ids.reduce((a,b)=>a<b?a:b))
  const pairs=[], inventory=frozen??[], evidence=[]
  const review={grade:1,total:0,items:[]}
  for(const docs of labels.values()){
    for(const grade of docs.values())review.grade=Math.max(review.grade,grade)
  }
  for(const id of [...labels.keys()].sort()){
    const docs=labels.get(id)
    const grades=[...docs.values()].sort((x,y)=>y-x).slice(0,k)
    const ideal=grades.reduce((sum,g,i)=>sum+g*discount(i),0)
    const missing=new Map()
    const base=evaluate(a.get(id),docs,k,ideal,missing,'base')
    const next=evaluate(b.get(id),docs,k,ideal,missing,'candidate')
    rankMissing(review,missing,id,grades,k,ideal,base,next)
    pairs.push({id,base:base.score,candidate:next.score})
    if(expected)pairs.at(-1).group=representatives[expected.get(id)]
    else inventory.push([id])
    evidence.push({id,ideal,base,candidate:next})
  }
  review.items=review.items.sort(orderImpact).slice(0,100)
  return {pairs,inventory,k,evidence,review,inventorySource:expected?'external':'judgments'}
}

// Synthetic help-center queries. The first has a tie across rank two.
export const example=[
  'reset 0 guide 3\nreset 0 faq 1\nrefund 0 policy 2\nrefund 0 form 1\nexport 0 csv 2',
  'reset Q0 guide 1 9 base\nreset Q0 faq 2 8 base\nrefund Q0 form 1 8 base\nrefund Q0 policy 2 7 base\nexport Q0 csv 1 5 base',
  'reset Q0 guide 1 9 new\nreset Q0 faq 2 8 new\nreset Q0 blog 3 8 new\nrefund Q0 policy 1 8 new\nrefund Q0 form 2 7 new\nexport Q0 csv 1 5 new'
]

// Only use evidence generated by compareRuns. Rearrangements are independent
// across runs and queries. A common production tie-break may be more restrictive.
export function auditComparison(comparison, threshold, budget) {
  const {pairs, inventory, k, evidence} = comparison
  const report = audit(pairs, threshold, budget, inventory)
  report.inventorySource = comparison.inventorySource
  if (report.inventorySource === 'judgments') report.coverage = null
  const sensitive = []
  const certain = new Set()
  for (const {id, base, candidate} of evidence) {
    const best = candidate.high - base.low
    const worst = candidate.low - base.high
    if (isSevere(best, report.threshold)) certain.add(id)
    else if (isSevere(worst, report.threshold)) sensitive.push({id, worst, best})
  }
  const guaranteed = certain.size
  const possible = guaranteed + sensitive.length
  const verdict = guaranteed > report.budget ? 'HOLD' :
    possible > report.budget ? 'REVIEW' : 'WITHIN BUDGET'
  const result = {...report, expectedDecision:report.decision, decision:verdict, cutoff:k, evidence, review:comparison.review,
    tiePolicy:{guaranteed, possible, sensitive}}
  result.leaveOneOut = leaveOneOut(result, certain, new Set(sensitive.map(x=>x.id)))
  return result
}

export function auditRuns({qrels, baseline, candidate, k, threshold, budget, inventory}) {
  return auditComparison(compareRuns(qrels, baseline, candidate, k, inventory), threshold, budget)
}

// Replays contain inputs only. A reader must rebuild all derived evidence.
const format = 'rankshift/runs-v1'
const fields = ['format','qrels','baseline','candidate','k','threshold','budget','groups']

export function packReplay({qrels,baseline,candidate,k,threshold,budget,inventory}) {
  const groups = inventory === undefined ? null : inventory
  if (inventory === null) throw Error('Invalid inventory')
  const bytes = new TextEncoder().encode(JSON.stringify({
    format,qrels,baseline,candidate,k,threshold,budget,groups
  }))
  // Refuse an export that cannot be opened by the other client.
  readReplay(bytes)
  return bytes
}

export function readReplay(bytes) {
  if (bytes.byteLength > 2000000) throw Error('Replay exceeds 2 MB')
  const input = parseJSON(bytes)
  if (input?.format !== format || Object.keys(input).length !== fields.length ||
      fields.some(key=>!Object.hasOwn(input,key)))
    throw Error('Expected a Rankshift v1 replay with inputs only')
  const {qrels,baseline,candidate,k,threshold,budget,groups} = input
  const comparison = compareRuns(qrels,baseline,candidate,k,groups === null ? undefined : groups)
  const report = auditComparison(comparison,threshold,budget)
  return {input,comparison,report}
}
