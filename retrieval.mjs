import {audit, isSevere} from './audit.mjs'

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
function evaluate(run,labels,k,ideal){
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
    for(let i=0;i<slots;i++){
      const weight=discount(start+i)
      expected+=mean*weight
      low+=gains[i]*weight
      high+=gains[gains.length-1-i]*weight
    }
  }
  const normalize=x=>ideal?Math.min(1,x/ideal):0
  return {score:normalize(expected),low:normalize(low),high:normalize(high),unjudged,tiedSlots,collapsedBoundaries}
}

export function compareRuns(qrels,baseline,candidate,k=10){
  if(!Number.isInteger(k)||k<1||k>1000)throw Error('Cutoff must be an integer from 1 to 1000')
  const labels=parse(qrels,'Judgments',true)
  const a=parse(baseline,'Baseline'), b=parse(candidate,'Candidate')
  for(const run of [a,b]){
    if(run.size!==labels.size||[...labels.keys()].some(id=>!run.has(id)))
      throw Error('Each run must contain exactly the judged queries')
  }
  const pairs=[], inventory=[], evidence=[]
  for(const id of [...labels.keys()].sort()){
    const docs=labels.get(id)
    const ideal=[...docs.values()].sort((x,y)=>y-x).slice(0,k)
      .reduce((sum,g,i)=>sum+g*discount(i),0)
    const base=evaluate(a.get(id),docs,k,ideal)
    const next=evaluate(b.get(id),docs,k,ideal)
    pairs.push({id,base:base.score,candidate:next.score})
    inventory.push([id])
    evidence.push({id,ideal,base,candidate:next})
  }
  return {pairs,inventory,k,evidence}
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
  const sensitive = []
  let guaranteed = 0
  for (const {id, base, candidate} of evidence) {
    const best = candidate.high - base.low
    const worst = candidate.low - base.high
    if (isSevere(best, report.threshold)) guaranteed++
    else if (isSevere(worst, report.threshold)) sensitive.push({id, worst, best})
  }
  const possible = guaranteed + sensitive.length
  const verdict = guaranteed > report.budget ? 'HOLD' :
    possible > report.budget ? 'REVIEW' : 'WITHIN BUDGET'
  return {...report, expectedDecision:report.decision, decision:verdict, cutoff:k, evidence,
    tiePolicy:{guaranteed, possible, sensitive}}
}

export function auditRuns({qrels, baseline, candidate, k, threshold, budget}) {
  return auditComparison(compareRuns(qrels, baseline, candidate, k), threshold, budget)
}
