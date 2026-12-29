// IDs are opaque, case-sensitive labels. Edges point from earlier to later.
const int=(x,a,b)=>Number.isInteger(x)&&x>=a&&x<=b
export function validate(job){
  if(!job||typeof job!=='object'||Object.keys(job).length!==2||
      !Object.hasOwn(job,'ids')||!Object.hasOwn(job,'claims'))throw Error('fields')
  const {ids,claims}=job
  if(!Array.isArray(ids)||!int(ids.length,2,18)||new Set(ids).size!==ids.length)throw Error('ids')
  for(const id of ids)if(typeof id!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_-]{0,11}$/.test(id))throw Error('ids')
  if(!Array.isArray(claims)||claims.length>120)throw Error('claims')
  const seen=new Set()
  for(const row of claims){
    if(!Array.isArray(row)||row.length!==3)throw Error('row')
    const [a,b,w]=row
    if(a===b||!ids.includes(a)||!ids.includes(b))throw Error('context')
    if(!int(w,0,999))throw Error('weight')
    const key=a+':'+b
    if(seen.has(key))throw Error('duplicate')
    seen.add(key)
  }
  return job
}

// One explicit closed path, or null for an acyclic graph.
export function cycle({ids,claims},fixedOnly=false){
  const path=[],done=new Set()
  function visit(id){
    if(done.has(id))return null
    const i=path.indexOf(id)
    if(i>=0)return [...path.slice(i),id]
    path.push(id)
    for(const [a,b,w] of claims)if(a===id&&(!fixedOnly||!w)){
      const result=visit(b)
      if(result)return result
    }
    path.pop()
    done.add(id)
    return null
  }
  for(const id of ids){
    const result=visit(id)
    if(result)return result
  }
  return null
}
const bitIndex=bit=>31-Math.clz32(bit)
const INF=1e9
export function solve(input){
  const job=structuredClone(validate(input))
  const {ids,claims}=job, bad=cycle(job,true)
  if(bad)throw Error('cycle '+bad.join(' '))
  const n=ids.length,size=1<<n,last=size-1
  const required=new Int32Array(n)
  // Add context j to the prefix. Pay for every missing soft predecessor
  // exactly once, at its intended successor's arrival.
  const missing=ids.map(()=>new Int32Array(size))
  for(const [a,b,w] of claims){
    const i=ids.indexOf(a),j=ids.indexOf(b)
    if(w===0)required[j]|=1<<i
    else missing[j][1<<i]=w
  }
  for(const row of missing){
    for(let m=1;m<size;m++){
      const low=m&-m
      if(low!==m)row[m]=row[low]+row[m-low]
    }
  }
  const forward=new Int32Array(size).fill(INF),backward=forward.slice()
  // 18! < Number.MAX_SAFE_INTEGER. No count can exceed 18!.
  const before=new Float64Array(size),after=new Float64Array(size)
  const prev=new Uint8Array(size),next=new Uint8Array(size)
  forward[0]=0
  before[0]=1
  for(let m=0;m<last;m++){
    if(!before[m])continue
    const rest=last^m
    for(let bits=rest;bits;bits&=bits-1){
      const bit=bits&-bits,i=bitIndex(bit),child=m|bit
      if(required[i]&rest)continue
      const c=forward[m]+missing[i][rest]
      if(c<forward[child]){
        forward[child]=c
        before[child]=before[m]
        prev[child]=i
      }else if(c===forward[child])before[child]+=before[m]
    }
  }
  const cost=forward[last],count=before[last]
  const minima=new Int32Array(n*n).fill(INF),cut=new Int32Array(n*n)
  const support=new Float64Array(n*n)
  backward[last]=0
  after[last]=1
  for(let m=last-1;m>=0;m--){
    if(!before[m])continue
    const rest=last^m
    for(let bits=rest;bits;bits&=bits-1){
      const bit=bits&-bits,i=bitIndex(bit),child=m|bit
      if(required[i]&rest)continue
      const c=missing[i][rest]+backward[child]
      if(c<backward[m]){
        backward[m]=c
        after[m]=after[child]
        next[m]=i
      }else if(c===backward[m])after[m]+=after[child]
      // Each order with i before j crosses exactly one such transition
      // that adds i while j is still absent. No double counting.
      const full=forward[m]+c,ways=full===cost?before[m]*after[child]:0
      for(let later=rest^bit;later;later&=later-1){
        const k=i*n+bitIndex(later&-later)
        if(full<minima[k]){minima[k]=full;cut[k]=m}
        support[k]+=ways
      }
    }
  }
  if(cost!==backward[0]||count!==after[0])throw Error('inconsistent')
  function finish(m,order){
    while(m!==last){
      const i=next[m]
      order.push(ids[i])
      m|=1<<i
    }
    return order
  }
  function witness(m,i){
    const initial=m,order=[]
    while(m){
      const j=prev[m]
      order.push(ids[j])
      m^=1<<j
    }
    order.reverse().push(ids[i])
    return finish(initial|1<<i,order)
  }
  const pairs=[]
  for(let i=0;i<n;i++)for(let j=0;j<n;j++)if(i!==j){
    const k=i*n+j,possible=minima[k]!==INF
    if(support[k]+support[j*n+i]!==count)throw Error('partition')
    pairs.push({a:ids[i],b:ids[j],cost:possible?minima[k]:null,count:support[k],
      order:possible?witness(cut[k],i):null})
  }
  return {job,cost,count,order:finish(0,[]),pairs}
}
