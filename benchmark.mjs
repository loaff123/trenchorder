// Run with Node 24. All records are synthetic and represent directed observations.
import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import { solve } from './core.mjs'

const seed = 0x741c92b3
let random = seed
function draw(n) {
  random ^= random << 13
  random ^= random >>> 17
  random ^= random << 5
  return Math.floor((random >>> 0) * n / 2 ** 32)
}
function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = draw(i + 1)
    ;[list[i], list[j]] = [list[j], list[i]]
  }
  return list
}
const range = n => Array.from({length:n}, (_, i) => i)
const groups = ['clean', 'equalLoop', 'sparse', 'weighted', 'hardChain', 'dense']
const sizes = [6, 8, 10, 12]
function generate(group, n) {
  const ids = range(n).map(i => 'C' + (101+i))
  const hidden = shuffle(ids.slice())
  const claims = []
  const add = (i,j,w) => claims.push([hidden[i],hidden[j],w])
  const weight = () => 1 + draw(9)
  if (group === 'stress') {
    for (let i = 0; i < 10; i++) add(i,i+1,0)
    const other = []
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++)
      if (i !== j && !(i < 10 && j === i+1)) other.push([i,j])
    for (const [i,j] of shuffle(other).slice(0,110)) add(i,j,1+draw(999))
    return {ids,claims:shuffle(claims)}
  }
  // Reserve the first consecutive triple for a known conflict. Its labels
  // and record order are shuffled independently. No fixed edge points back.
  if (group !== 'clean') {
    const cost = () => group === 'equalLoop' ? 1 : weight()
    add(0,1,group === 'hardChain' ? 0 : cost())
    add(1,2,group === 'hardChain' ? 0 : cost())
    add(2,0,cost())
  }
  for (let i=0; i<n; i++) for (let j=i+1; j<n; j++) {
    if (group !== 'clean' && j < 3) continue
    const density = {clean:40, equalLoop:30, sparse:22, weighted:50, hardChain:55, dense:87}[group]
    if (draw(100) >= density) continue
    const clean = group === 'clean' || group === 'equalLoop'
    const hard = draw(100) < (group === 'hardChain' ? 40 : 12)
    const reverse = !clean && !hard && draw(100) < 40
    const a = reverse ? j : i, b = reverse ? i : j
    add(a,b,hard ? 0 : weight())
    if (!clean && draw(100) < (group === 'dense' ? 42 : 12)) add(b,a,weight())
  }
  return {ids,claims:shuffle(claims)}
}

function numeric({ids,claims}) {
  return claims.map(([a,b,w])=>[ids.indexOf(a),ids.indexOf(b),w])
}
function closure(n,edges) {
  const fixed = range(n).map(()=>new Uint8Array(n))
  for (const [a,b,cost] of edges) if (cost===0) fixed[a][b]=1
  for (let k=0; k<n; k++) for (let i=0; i<n; i++) if (fixed[i][k])
    for (let j=0; j<n; j++) fixed[i][j] |= fixed[k][j]
  return fixed
}

// Find the first DFS cycle. Remove its cheapest nonmandatory record and
// repeat, then try restoring discarded records in descending penalty order.
function cut(job) {
  const edges=numeric(job), n=job.ids.length
  const out=range(n).map(()=>[])
  edges.forEach(([a],i)=>out[a].push(i))
  const removed = new Set()
  function cycle() {
    const visited=new Set(), active=new Map(), path=[]
    function dfs(u) {
      if (active.has(u)) return path.slice(active.get(u))
      if (visited.has(u)) return null
      visited.add(u)
      active.set(u,path.length)
      for (const i of out[u]) {
        if (removed.has(i)) continue
        path.push(i)
        const found=dfs(edges[i][1])
        if (found) return found
        path.pop()
      }
      active.delete(u)
      return null
    }
    for (let u=0; u<n; u++) {
      const found=dfs(u)
      if (found) return found
    }
    return null
  }
  const byCost=(i,j)=>edges[i][2]-edges[j][2] || i-j
  for (let loop=cycle(); loop; loop=cycle()) {
    const [i]=loop.filter(i=>edges[i][2]).sort(byCost)
    if (i===undefined) throw Error('mandatory cycle')
    removed.add(i)
  }
  for (const i of [...removed].sort((i,j)=>-byCost(i,j))) {
    removed.delete(i)
    if (cycle()) removed.add(i)
  }
  const pending=range(n).map(()=>0), order=[]
  edges.forEach(([,b],i)=>{if (!removed.has(i)) pending[b]++})
  while (order.length<n) {
    const u=pending.indexOf(0)
    if (u<0) throw Error('residual cycle')
    pending[u]=-1
    order.push(job.ids[u])
    for (const i of out[u]) if (!removed.has(i)) pending[edges[i][1]]--
  }
  return order
}

// A stronger local baseline. Construct in three orders. Try every legal
// gap for insertion, respecting hard paths even through unplaced vertices.
// From each candidate choose the steepest improving relocation to convergence.
function insert(job) {
  const n=job.ids.length, edges=numeric(job), hard=closure(n,edges)
  const weights=range(n).map(()=>new Int32Array(n)), incident=range(n).map(()=>0)
  for (const [a,b,w] of edges) {
    weights[a][b]=w
    incident[a]+=w
    incident[b]+=w
  }
  function gap(order,x) {
    let low=0,high=order.length,delta=0
    for (let i=0; i<order.length; i++) {
      const y=order[i]
      if (hard[y][x]) low=i+1
      if (hard[x][y]) high=Math.min(i,high)
      delta+=weights[y][x]
    }
    if (low>high) throw Error('no legal gap')
    let best=Infinity,at=-1
    for (let i=0; i<=high; i++) {
      if (i>=low && delta<best) {best=delta;at=i}
      if (i<high) delta+=weights[x][order[i]]-weights[order[i]][x]
    }
    const result=order.slice()
    result.splice(at,0,x)
    return {order:result,cost:best}
  }
  let winner=null
  const seeds=[range(n),range(n).reverse(),range(n).sort((i,j)=>incident[j]-incident[i])]
  for (const seedOrder of seeds) {
    let order=[],cost=0
    for (const x of seedOrder) {
      const trial=gap(order,x)
      order=trial.order
      cost+=trial.cost
    }
    while (cost>0) {
      let move=null
      for (let k=0; k<n; k++) {
        const x=order[k]
        let old=0
        for (let i=0; i<n; i++)
          old += i<k ? weights[x][order[i]] : weights[order[i]][x]
        const trial=gap(order.filter(y=>y!==x),x)
        const next=cost-old+trial.cost
        if (next<(move?.cost??cost)) move={cost:next,order:trial.order}
      }
      if (!move) break
      ;({order,cost}=move)
    }
    if (!winner || cost<winner.cost) winner={order,cost}
  }
  return winner.order.map(i=>job.ids[i])
}

// All costs are computed again on full returned orders, including the
// original claims discarded by the cycle heuristic.
function score(job,order) {
  const pos=new Map(order.map((x,i)=>[x,i]))
  assert.ok(order.length===job.ids.length && job.ids.every(x=>pos.has(x)))
  let cost=0
  for (const [a,b,w] of job.claims) if (pos.get(a)>pos.get(b)) {
    assert.ok(w>0)
    cost+=w
  }
  return cost
}
function audit(job,out) {
  assert.equal(score(job,out.order),out.cost)
  assert.ok(Number.isSafeInteger(out.count) && out.count>0)
  const hard=closure(job.ids.length,numeric(job))
  let k=0
  for (const [i,a] of job.ids.entries()) for (const [j,b] of job.ids.entries()) {
    if (i===j) continue
    const pair=out.pairs[k++]
    assert.ok(pair.a===a && pair.b===b)
    if (hard[j][i]) {
      assert.ok(pair.order===null && pair.cost===null && pair.count===0)
      continue
    }
    assert.ok(pair.order.indexOf(a)<pair.order.indexOf(b))
    assert.equal(score(job,pair.order),pair.cost)
    assert.ok(pair.cost>=out.cost && Number.isSafeInteger(pair.count) && pair.count>=0)
    assert.equal(pair.count>0,pair.cost===out.cost)
    const other=out.pairs[j*(job.ids.length-1)+(i<j?i:i-1)]
    assert.equal(pair.count+other.count,out.count)
  }
  assert.equal(out.pairs.length,k)
}

const methods={cut,insert,exact:solve}
const orders=[['cut','insert','exact'], ['cut','exact','insert'],
  ['insert','cut','exact'], ['insert','exact','cut'],
  ['exact','cut','insert'], ['exact','insert','cut']]
function run({group,job,order}) {
  const result={}, ms={}
  for (const method of order) {
    const t=performance.now()
    result[method]=methods[method](job)
    ms[method]=+(performance.now()-t).toFixed(5)
  }
  const {exact}=result
  audit(job,exact)
  const gaps={}
  for (const m of ['cut','insert']) {
    gaps[m]=score(job,result[m])-exact.cost
    assert.ok(gaps[m]>=0)
  }
  if (group==='clean') assert.ok(exact.cost===0 && gaps.cut===0)
  if (group==='equalLoop') assert.equal(exact.cost,1)
  if (group!=='clean') assert.ok(exact.cost>0)
  return {group,job,cost:exact.cost,count:exact.count,order:exact.order,
    cutOrder:result.cut,insertOrder:result.insert,gaps,ms}
}
const cases=[]
for (let i=0; i<24; i++) for (const n of sizes) for (const group of groups)
  cases.push({group,job:generate(group,n),order:orders[i%orders.length]})
for (const c of cases.slice(0,24)) run(c)
const rows=cases.map(run)
function summary(rows) {
  const count=f=>rows.filter(f).length
  function vs(key) {
    const gaps=rows.map(r=>r.gaps[key])
    return {wins:count(r=>r.gaps[key]>0),ties:count(r=>r.gaps[key]===0),
      totalGap:gaps.reduce((x,y)=>x+y,0),maxGap:Math.max(...gaps)}
  }
  return {jobs:rows.length,positiveCost:count(r=>r.cost>0),multipleOrders:count(r=>r.count>1),
    cut:vs('cut'),insert:vs('insert'),beatsBoth:count(r=>r.gaps.cut>0 && r.gaps.insert>0)}
}
function timing(key) {
  const ms=rows.map(r=>r.ms[key]).sort((a,b)=>a-b)
  return {p50:ms[Math.ceil(.5*ms.length)-1],p95:ms[Math.ceil(.95*ms.length)-1],max:ms.at(-1)}
}
const ms=Object.fromEntries(Object.keys(methods).map(k=>[k,timing(k)]))
function stressRun(job,key) {
  const start=performance.now()
  const out=solve(job)
  ms[key]=+(performance.now()-start).toFixed(5)
  audit(job,out)
  return {job,cost:out.cost,count:out.count,order:out.order}
}
const stress=stressRun(generate('stress',18),'stress')
const free=stressRun({ids:stress.job.ids,claims:[]},'free')
assert.equal(free.count,6402373705728000)
const rssKiB=process.resourceUsage().maxRSS
function witness(match) {
  const r=rows.find(match)
  if (!r) return null
  const {ms,...result}=r
  return result
}
console.log(JSON.stringify({seed,groups,sizes,warmups:24,
  design:'Synthetic cases. Six method orders each used four times per group and size. Single thread. No per-method timeout.',
  timing:'All planners receive the same input. Exact includes counts and conditional witnesses. Heuristics return one order. Score checks excluded. Peak RSS is process-wide on Linux.',
  measures:'Positive gap means excess violated weight relative to exact. Wins count strict improvements by the exact method.',
  all:summary(rows),byGroup:Object.fromEntries(groups.map(g=>[g,summary(rows.filter(r=>r.group===g))])),
  examples:{both:witness(r=>r.gaps.cut>0&&r.gaps.insert>0),
    cutOnly:witness(r=>r.gaps.cut>0&&r.gaps.insert===0),
    insertOnly:witness(r=>r.gaps.insert>0&&r.gaps.cut===0),
    tie:witness(r=>r.cost>0&&!r.gaps.cut&&!r.gaps.insert&&r.count>1)},
  stress,free,ms,rssKiB},null,2))
if (ms.stress>=5000 || ms.free>=5000 || rssKiB>=384*1024) process.exitCode=1
