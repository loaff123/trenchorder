import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {solve,validate,cycle} from './core.mjs'
import {edit,parse,pair,violations,breakEven,csv,blocker} from './formats.mjs'
import courtyard from './examples/courtyard.json' with {type:'json'}

const demo=solve(courtyard)
const two=(claims=[])=>({ids:['A','B'],claims})
const labels=n=>Array.from({length:n},(_,i)=>'C'+i)

test('courtyard separates disagreement from impossibility',()=>{
  assert.deepEqual([demo.cost,demo.count],[5,7])
  const fields=(a,b)=>{
    const p=pair(demo,a,b)
    return [p.cost,p.count]
  }
  assert.deepEqual(fields('Wall','Floor'),[5,3])
  assert.deepEqual(fields('Floor','Wall'),[5,4])
  assert.deepEqual(fields('Silt','Fill'),[9,0])
  assert.deepEqual(fields('Wall','Base'),[null,0])
  assert.throws(()=>pair(demo,'Wall','Wall'),/pair/)
})

test('all displayed witnesses respect their direction and attain their reported cost',()=>{
  const {job,pairs,count,cost}=demo
  assert.equal(pairs.length,56)
  for(const p of pairs){
    assert.equal(p.count+pair(demo,p.b,p.a).count,count)
    if(p.cost===null){
      assert.equal(p.order,null)
      assert.equal(p.count,0)
      continue
    }
    assert.equal(p.count>0,p.cost===cost)
    assert.ok(p.order.indexOf(p.a)<p.order.indexOf(p.b))
    assert.equal(violations(job,p.order).reduce((s,r)=>s+r[2],0),p.cost)
  }
})

test('raw observations are retained as an independent snapshot',()=>{
  const input=structuredClone(courtyard)
  const r=solve(input)
  assert.deepEqual(input,courtyard)
  input.ids.reverse()
  input.claims[0][2]=999
  assert.deepEqual(r,demo)
})

test('the fixed cycle report skips an unrelated prefix and a distracting soft cycle',()=>{
  const job=edit('X,A,B,C','X,A,!\nA,X,1\nA,B,!\nB,C,!\nC,A,!')
  assert.deepEqual(cycle(job,true),['A','B','C','A'])
  assert.throws(()=>solve(job),/cycle A B C A/)
  assert.equal(cycle(courtyard,true),null)
  assert.ok(cycle(courtyard))
})

test('a transitive fixed path defeats even the largest contrary penalty',()=>{
  const r=solve(edit('A,B,C','A,B,!\nB,C,!\nC,A,999'))
  assert.equal(r.cost,999)
  assert.equal(r.count,1)
  assert.equal(pair(r,'C','A').cost,null)
  assert.equal(breakEven(r,'C','A'),null)
  assert.equal(breakEven(r,'A','B'),null)
  assert.equal(breakEven(r,'A','C'),null)
})

test('an unrelated context multiplies total orders without adding a new conflict',()=>{
  const r=solve(edit('A,B,C','A,B,1'))
  assert.equal(r.count,3)
  assert.equal(pair(r,'A','C').count,2)
  assert.equal(pair(r,'C','A').count,1)
  assert.equal(pair(r,'B','A').cost,1)
  assert.equal(pair(r,'B','A').count,0)
})

test('two reciprocal rows each charge only their own contrary class',()=>{
  const r=solve(two([['A','B',6],['B','A',4]]))
  assert.deepEqual([r.cost,r.count],[4,1])
  assert.equal(pair(r,'B','A').cost,6)
  assert.equal(breakEven(r,'A','B'),4)
  assert.equal(breakEven(r,'B','A'),6)
})

test('a shared weak point can be cheaper than cutting two individually cheaper claims',()=>{
  const r=solve(edit('A,B,C,D','A,B,3\nB,C,2\nB,D,2\nC,A,!\nD,A,!'))
  assert.equal(r.cost,3)
  assert.equal(r.count,2)
  assert.equal(pair(r,'A','B').cost,4)
  assert.deepEqual(violations(r.job,r.order),[['A','B',3]])
})

test('a single reweighting on either side of the predicted tie changes support',()=>{
  assert.equal(breakEven(demo,'Silt','Fill'),6)
  for(const [weight,forward,reverse] of [[5,0,7],[6,17,7],[7,17,0]]){
    const job=structuredClone(courtyard)
    job.claims.find(([a,b])=>a==='Silt'&&b==='Fill')[2]=weight
    const r=solve(job)
    assert.equal(pair(r,'Silt','Fill').count,forward)
    assert.equal(pair(r,'Fill','Silt').count,reverse)
    assert.equal(breakEven(r,'Silt','Fill'),6)
  }
})

test('CSV omits unattainable tie weights beyond the editable domain',()=>{
  const r=solve(edit('A,B,C,D','A,B,1\nB,C,999\nB,D,999\nC,A,!\nD,A,!'))
  assert.equal(breakEven(r,'A','B'),1998)
  assert.equal(csv(r).split('\r\n')[1].split(',')[7],'')
})

test('CSV distinguishes a blocked direction from a costly reversal and retains IDs',()=>{
  const rows=csv(solve(edit('01,b,C','01,b,!\nb,C,7'))).split('\r\n')
  assert.equal(rows.pop(),'')
  assert.equal(rows.length,7)
  assert.ok(rows.every(line=>line.split(',').length===10))
  assert.ok(rows.includes('b,01,,blocked,,0,1,,,'))
  assert.ok(rows.includes('01,b,fixed,0,0,1,1,,01 b C,'))
  assert.ok(rows.some(row=>row.startsWith('C,b,,7,7,0,1,,')&&row.endsWith(',b>C')))
})

test('18! and every half partition remain exact',()=>{
  const r=solve({ids:labels(18),claims:[]})
  let fact=1n
  for(let i=2n;i<=18n;i++)fact*=i
  assert.equal(BigInt(r.count),fact)
  assert.equal(r.pairs.length,306)
  assert.ok(r.pairs.every(p=>p.cost===0&&BigInt(p.count)*2n===fact))
})

test('120 claims allow total costs beyond signed 16-bit range',()=>{
  const ids=labels(16)
  const claims=ids.slice(1).map((x,i)=>[ids[i],x,0])
  for(let i=2;i<ids.length;i++)for(let j=0;j<i-1;j++)claims.push([ids[i],ids[j],999])
  assert.equal(claims.length,120)
  const r=solve({ids,claims})
  assert.deepEqual([r.cost,r.count],[105*999,1])
  assert.throws(()=>validate({ids,claims:[...claims,[ids[0],ids[2],1]]}),/claims/)
})

test('labels are unique, case sensitive, bounded, and safe for unquoted CSV',()=>{
  validate({ids:['a','A','constructor','0123456789_-'],claims:[]})
  for(const ids of [['A'],['A','A'],labels(19),...[null,'','+1','-B','=1','A,B','A B','a'.repeat(13)].map(x=>['A',x])])
    assert.throws(()=>validate({ids,claims:[]}),/ids/)
})

test('bad endpoints, repeated records, invalid costs and unexpected fields fail closed',()=>{
  for(const w of [null,true,'1',NaN,Infinity,-1,1.1,1000])
    assert.throws(()=>solve(two([['A','B',w]])),/weight/)
  for(const endpoint of ['A','C'])assert.throws(()=>solve(two([['A',endpoint,1]])),/context/)
  assert.throws(()=>solve(two([['A','B',1],['A','B',0]])),/duplicate/)
  assert.throws(()=>solve(two([['A','B']])),/row/)
  assert.throws(()=>solve({...two(),extra:1}),/fields/)
})

test('editor accepts blank claims and CRLF and rejects ambiguous weights with a line number',()=>{
  assert.deepEqual(edit(' A, B ',' '),two())
  assert.deepEqual(edit('A,B','A, B, !\r\nB,A,999'),two([['A','B',0],['B','A',999]]))
  for(const w of ['0','01','1.0','1e2','!!','1000',''])
    assert.throws(()=>edit('A,B','A,B,!\nB,A,'+w),/row 2/)
})

test('JSON parser rejects duplicate keys, escaped labels, alternate number encodings and oversized input',()=>{
  assert.deepEqual(parse(JSON.stringify(two(),null,2)),two())
  for(const raw of ['{"ids":["A","B"],"claims":[],"claims":[]}',String.raw`{"ids":["\u0041","B"],"claims":[]}`,
    '{"ids":["A","B"],"claims":[["A","B",1.0]]}'])assert.throws(()=>parse(raw),/JSON/)
  assert.throws(()=>parse(' '.repeat(1048577)),/size/)
})

test('a candidate order must be a complete permutation respecting all fixed claims',()=>{
  const job=two([['A','B',0]])
  for(const order of [['A'],['A','A'],['B','X'],['A','B','A']])
    assert.throws(()=>violations(job,order),/order/)
  assert.throws(()=>violations(job,['B','A']),/fixed/)
})

const cli=(...args)=>spawnSync(process.execPath,['cli.mjs',...args],{cwd:import.meta.dirname,encoding:'utf8'})
const example='examples/courtyard.json'
test('CLI reproduces the archived report and pair table',()=>{
  const plan=cli('plan',example)
  assert.equal(plan.status,0)
  assert.equal(plan.stdout,readFileSync(new URL('./evidence/plan.json',import.meta.url),'utf8'))
  assert.equal(cli('csv',example).stdout,csv(demo))
  assert.equal(cli('verify',example,'evidence/plan.json').stdout,'Verified\n')
  assert.match(cli('demo').stdout,/Minimum cost 5 Optimal orders 7/)
})

test('CLI refuses a count-preserving corruption, invalid invocation and unreadable input',()=>{
  for(const [args,error] of [
    [['verify',example,'evidence/damaged.json'],/Report mismatch/],
    [['demo','unexpected'],/demo/],
    [['plan','examples'],/Invalid file/],
    [['csv','LICENSE'],/Invalid JSON/]
  ]){
    const result=cli(...args)
    assert.equal(result.status,1)
    assert.equal(result.stdout,'')
    assert.match(result.stderr,error)
  }
})

test('blocked directions have a shortest contrary chain containing only fixed records',()=>{
  const r=solve(edit('A,B,C,D,E','A,B,!\nB,C,!\nC,D,!\nA,E,!\nE,D,!\nA,D,5'))
  assert.deepEqual(blocker(r.job,'D','A'),['A','E','D'])
  for(const result of [r,demo])for(const p of result.pairs){
    const path=blocker(result.job,p.a,p.b)
    assert.equal(path===null,p.cost!==null)
    if(!path)continue
    assert.equal(path[0],p.b)
    assert.equal(path.at(-1),p.a)
    for(let i=1;i<path.length;i++)
      assert.ok(result.job.claims.some(([a,b,w])=>!w&&a===path[i-1]&&b===path[i]))
  }
})

test('reversing every observation reverses conditional costs and support',()=>{
  for(const job of [courtyard,edit('A,B,C,D','A,B,2\nB,A,4\nA,C,!\nC,D,9\nD,A,7')]){
    const reverse=solve({ids:job.ids.toReversed(),claims:job.claims.map(([a,b,w])=>[b,a,w])})
    for(const p of solve(job).pairs){
      const q=pair(reverse,p.b,p.a)
      assert.deepEqual([q.cost,q.count],[p.cost,p.count])
    }
  }
})
