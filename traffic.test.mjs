import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {audit, stress} from './audit.mjs'

const rows = JSON.parse(readFileSync(new URL('sample.json', import.meta.url)))
const pair = (delta,i) => ({id:String(i),base:Math.max(0,-delta),candidate:Math.max(0,delta)})
const close = (a,b) => assert.ok(Math.abs(a-b)<1e-12, a+' vs '+b)

test('a permutation cannot change seeded draws, tie order or transfers',()=>{
  const r=audit(rows)
  assert.deepEqual(r,audit([...rows].reverse()))
  assert.deepEqual(r.interval.map(x=>x.toFixed(5)),['0.00601','0.02584'])
  close(r.traffic.breakEven,0.02664019556860118)
  close(stress(r,r.traffic.breakEven).change,0)
  assert.ok(stress(r,0.026).change>0 && stress(r,0.027).change<0)
  close(stress(r,0.03).change,-0.001302771366314581)
})

test('transfer plan conserves share, caps each group and reproduces the score',()=>{
  const report=audit(rows)
  for(const b of [0,0.001,0.025,0.1,0.5,1]){
    const groups=new Map()
    for(const r of rows){
      const g=groups.get(r.group)??{n:0,delta:0,mass:0}
      g.n++;g.delta+=r.candidate-r.base;g.mass=g.n/rows.length
      groups.set(r.group,g)
    }
    const s=stress(report,b)
    for(const t of s.transfers){
      groups.get(t.from).mass-=t.mass
      groups.get(t.to).mass+=t.mass
    }
    let total=0,change=0,tv=0
    for(const g of groups.values()){
      assert.ok(g.mass>=-1e-12 && g.mass<=2*g.n/rows.length+1e-12)
      total+=g.mass;change+=g.mass*g.delta/g.n
      tv+=Math.abs(g.mass-g.n/rows.length)/2
    }
    close(total,1);close(change,s.change);close(tv,s.moved)
    assert.ok(tv<=b+1e-12)
  }
})

test('independent exhaustive oracle for unequal group sizes and tied scores',()=>{
  for(const gains of [[1,-0.5,0.25],[0.25,0.25,0.5],[-1,0,1],[0,0,0]]){
    const rows=gains.flatMap((v,i)=>Array.from({length:i+1},(_,j)=>({...pair(v,i+'-'+j),group:String(i)})))
    const r=audit(rows)
    for(let budget=0;budget<=6;budget++){
      let best=Infinity
      for(let a=0;a<=2;a++) for(let b=0;b<=4;b++){
        const c=6-a-b
        if(c<0 || c>6 || Math.abs(a-1)+Math.abs(b-2)+Math.abs(c-3)>2*budget)continue
        best=Math.min(best,(a*gains[0]+b*gains[1]+c*gains[2])/6)
      }
      close(stress(r,budget/6).change,best)
    }
  }
})

test('constant gains, zero, losses, invalid budgets and one group',()=>{
  for(const d of [-1,0,0.5]){
    const r=audit([pair(d,1)])
    assert.equal(r.traffic.breakEven,d<=0?0:null)
    assert.deepEqual(stress(r,1),{budget:1,change:d,moved:0,transfers:[]})
    for(const b of [null,'1',NaN,Infinity,-1,1.01])assert.throws(()=>stress(r,b))
  }
})

test('10,000 individual groups stay within the linear transfer limit',()=>{
  const r=audit(Array.from({length:10000},(_,i)=>pair(i/10000-0.4,i)))
  assert.equal(r.traffic.moves.length,5000)
  close(stress(r,1).moved,0.5)
})
