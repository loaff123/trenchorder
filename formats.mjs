import {validate} from './core.mjs'
export function parse(raw){
  if(raw.length>1048576)throw Error('size')
  const job=JSON.parse(raw)
  if(raw.replace(/[ \n\t\r]+/g,'')!==JSON.stringify(job)||raw.includes('\\'))throw Error('JSON')
  return validate(job)
}
export function edit(list,lines){
  const ids=list.split(',').map(x=>x.trim())
  const claims=lines.trim()?lines.trim().split(/\r?\n/).map((line,index)=>{
    const fields=line.split(',').map(x=>x.trim())
    if(fields.length!==3||!(/^(?:!|[1-9]\d{0,2})$/).test(fields[2]))throw Error('row '+(index+1))
    return [fields[0],fields[1],fields[2]==='!'?0:Number(fields[2])]
  }):[]
  return validate({ids,claims})
}
export function pair(data,a,b){
  const p=data.pairs.find(p=>p.a===a&&p.b===b)
  if(!p)throw Error('pair')
  return p
}
export function violations({ids,claims},order){
  if(!Array.isArray(order)||order.length!==ids.length||!ids.every(x=>order.includes(x)))throw Error('order')
  const conflicts=[]
  for(const [a,b,w] of claims)if(order.indexOf(a)>order.indexOf(b)){
    if(!w)throw Error('fixed')
    conflicts.push([a,b,w])
  }
  return conflicts
}
// If a claim costs w when contradicted, changing its weight affects
// every order in the opposite class equally, leaving the other class alone.
export function breakEven(data,a,b){
  const claim=data.job.claims.find(row=>row[0]===a&&row[1]===b)
  if(!claim?.[2])return null
  const yes=pair(data,a,b),no=pair(data,b,a)
  if(yes.cost===null||no.cost===null)return null
  return yes.cost-no.cost+claim[2]
}
export function csv(data){
  const rows=[['earlier','later','claim','minimum_cost','extra_cost','optimal_orders','total_optimal_orders','tie_weight','example_order','conflicting_claims']]
  for(const {a,b,cost,count,order} of data.pairs){
    const claim=data.job.claims.find(row=>row[0]===a&&row[1]===b)
    const weight=claim?(claim[2]||'fixed'):''
    const tie=breakEven(data,a,b)
    const conflicts=order?violations(data.job,order).map(([x,y])=>x+'>'+y).join(' '):''
    rows.push([a,b,weight,cost??'blocked',cost===null?'':cost-data.cost,count,data.count,
      tie!==null&&tie>=1&&tie<=999?tie:'',order?.join(' ')??'',conflicts])
  }
  return rows.map(row=>row.join(',')).join('\r\n')+'\r\n'
}

// A fixed path b -> ... -> a is a certificate that a before b is blocked.
export function blocker(job,a,b){
  if(a===b||!job.ids.includes(a)||!job.ids.includes(b))throw Error('pair')
  const paths=new Map([[b,[b]]])
  for(const [here,path] of paths){
    for(const [x,y,w] of job.claims){
      if(w||x!==here||paths.has(y))continue
      if(y===a)return [...path,y]
      paths.set(y,[...path,y])
    }
  }
  return null
}
