import {solve,cycle} from './core.mjs'
import {edit,parse,pair,breakEven,violations,csv,blocker} from './formats.mjs'
const $=id=>document.getElementById(id)
let zh=false,example,data,first,second,custom=false
const t=(en,cn)=>zh?cn:en
function el(tag,txt='',cls=''){
  const node=document.createElement(tag)
  node.textContent=txt
  node.className=cls
  return node
}
const arrow=(a,b)=>a+' → '+b
const names=()=>({
  all:t('All best orders','全部最优序'),
  some:t('Some best orders','部分最优序'),
  none:t('Higher cost','代价更高'),
  lock:t('Blocked','不可行')
})
const marks={all:'✓',some:'±',none:'+',lock:'×'}
function status(p){
  return p.cost===null?'lock':p.count===0?'none':p.count===data.count?'all':'some'
}
function renderCard(a,b){
  const card=el('article'),p=pair(data,a,b)
  card.append(el('h3',arrow(a,b)))
  if(p.cost===null){
    card.append(el('p',t('Impossible under the fixed records.','与固定记录矛盾，无法成立。')))
    card.append(el('b',t('Fixed path — ','固定路径 · ')+blocker(data.job,a,b).join(' → ')))
    return card
  }
  card.append(el('b',t('Cost ','代价 ')+p.cost+' (+'+(p.cost-data.cost)+')  ·  '+p.count+' / '+data.count+t(' best orders',' 个最优排序')))
  const order=el('div','','order')
  for(const id of p.order){
    if(order.childNodes.length)order.append(' → ')
    order.append(el('span',id,id===a||id===b?'chosen':''))
  }
  card.append(order)
  const missed=violations(data.job,p.order).map(([x,y,w])=>arrow(x,y)+' ('+w+')')
  card.append(el('p',missed.length?t('Conflicts in this example — ','此排序违反的记录 · ')+missed.join('  ·  '):t('No conflicts.','无冲突。'),'conflict'))
  const w=breakEven(data,a,b)
  if(w!==null){
    const current=data.job.claims.find(r=>r[0]===a&&r[1]===b)[2]
    card.append(el('p',t('Record weight ','记录权重 ')+current+' · '+
      (w>=1&&w<=999?t('Both directions tie at weight ','仅调整该权重至以下数值时打平 ')+w:t('No tie within 1–999.','1–999 内无平局。'))))
  }
  return card
}
function select(a,b){
  first=a
  second=b
  $('focus').textContent=a+' / '+b
  $('jump').textContent=t('Compare ','比较 ')+a+' / '+b+' ↓'
  $('cards').replaceChildren(renderCard(a,b),renderCard(b,a))
  for(const btn of document.querySelectorAll('[data-a]')){
    const active=btn.dataset.a===a&&btn.dataset.b===b
    btn.setAttribute('aria-pressed',active)
    if(btn.closest('td'))btn.tabIndex=active?0:-1
  }
}
function link(btn,a,b){
  btn.dataset.a=a
  btn.dataset.b=b
  btn.onclick=()=>select(a,b)
}
function matrix(ids){
  const table=el('table'),head=table.createTHead().insertRow()
  table.setAttribute('aria-label',t('Row earlier than column','行早于列'))
  head.append(el('td',''))
  for(const id of ids){
    const th=el('th')
    th.scope='col'
    th.append(el('span',id))
    head.append(th)
  }
  const body=table.createTBody()
  for(const [i,a] of ids.entries()){
    const row=body.insertRow(),title=el('th',a)
    title.scope='row'
    row.append(title)
    for(const [j,b] of ids.entries()){
      const cell=row.insertCell()
      if(a===b){cell.textContent='·';continue}
      const p=pair(data,a,b),key=status(p)
      const btn=el('button',marks[key],key)
      btn.title=a+t(' before ',' 早于 ')+b+' · '+names()[key]
      btn.setAttribute('aria-label',btn.title)
      link(btn,a,b)
      btn.onkeydown=e=>{
        const dir={ArrowLeft:[0,-1],ArrowRight:[0,1],ArrowUp:[-1,0],ArrowDown:[1,0]}[e.key]
        if(!dir)return
        e.preventDefault()
        let x=i,y=j
        if(ids.length===2){x=j;y=i}
        else do{
          x=(x+dir[0]+ids.length)%ids.length
          y=(y+dir[1]+ids.length)%ids.length
        }while(x===y)
        const target=body.rows[x]?.cells[y+1]?.querySelector('button')
        if(target){
          target.focus({preventScroll:true})
          target.scrollIntoView({block:'nearest',inline:'nearest'})
          target.click()
        }
      }
      cell.append(btn)
    }
  }
  $('matrix').replaceChildren(table)
  $('legend').replaceChildren()
  for(const [key,title] of Object.entries(names())){
    const item=el('span')
    item.append(el('span',marks[key],'key '+key),title)
    $('legend').append(item)
  }
}
function render(){
  document.documentElement.lang=t('en','zh-Hans')
  $('lang').textContent=t('简体中文','English')
  for(const node of document.querySelectorAll('[data-t]'))node.textContent=t(...node.dataset.t.split('|'))
  if(!data)return
  $('audit').hidden=false
  $('kind').textContent=custom?t('Custom records','自定义记录'):t('Courtyard · synthetic example','庭院 · 合成示例')
  const {job:{ids,claims}}=data
  $('summary').replaceChildren()
  for(const [value,name] of [[data.cost,t('Minimum cost','最低代价')],[data.count,t('Best orders','最优排序数')],[ids.length,t('Contexts','单元数')],[claims.length,t('Records','记录数')]]){
    const item=el('span')
    item.append(el('b',value),name)
    $('summary').append(item)
  }
  matrix(ids)
  const path=cycle(data.job)
  $('loop').textContent=path?t('One cycle in the records — ','记录中的一个环 · ')+path.join(' → '):t('No cycles found.','未发现环。')
  $('rows').replaceChildren()
  for(const [a,b,w] of claims){
    const btn=el('button',arrow(a,b))
    btn.append(el('span',w||t('Fixed','固定')))
    link(btn,a,b)
    btn.onclick=()=>{
      select(a,b)
      $('details').scrollIntoView({block:'start'})
      $('focus').tabIndex=-1
      $('focus').focus({preventScroll:true})
    }
    $('rows').append(btn)
  }
  if(!ids.includes(first)||!ids.includes(second))[first,second]=ids
  select(first,second)
}
function reset(){
  data=solve(example)
  custom=false
  first='Wall'
  second='Floor'
  render()
}
$('reset').onclick=reset
$('lang').onclick=()=>{zh=!zh;render()}
$('help').onclick=()=>$('guide').showModal()
for(const btn of document.querySelectorAll('.close'))btn.onclick=()=>btn.closest('dialog').close()
$('edit').onclick=()=>{
  const job=data?.job??{ids:['A','B'],claims:[]}
  $('ids').value=job.ids.join(', ')
  $('lines').value=job.claims.map(([a,b,w])=>[a,b,w||'!'].join(',')).join('\n')
  $('invalid').textContent=''
  $('editor').showModal()
}
$('apply').onclick=()=>{
  try{
    data=solve(edit($('ids').value,$('lines').value))
  }catch(e){
    const [code,...rest]=e.message.split(' ')
    $('invalid').textContent=({
      cycle:t('Fixed cycle — ','固定关系成环 · ')+rest.join(' → '),
      ids:t('Check ID format, number and uniqueness.','检查编号格式、数量和唯一性。'),
      context:t('Use distinct, listed IDs in each record.','每行必须使用已列出且不同的编号。'),
      duplicate:t('Repeated direction. Keep one record per direction.','相同方向重复，请只保留一条。'),
      claims:t('Limit records to 120.','最多 120 条记录。'),
      row:t('Check fields and weight on line ','请检查字段和权重，行号 ')+rest[0]
    })[code]||t('Check records.','请检查记录。')
    return
  }
  custom=true
  $('editor').close()
  render()
}
for(const id of ['input','report','csv'])$(id).onclick=()=>{
  const plain=id==='csv'
  const content=plain?csv(data):JSON.stringify(id==='input'?data.job:data)+'\n'
  const a=el('a')
  a.href=URL.createObjectURL(new Blob([content],{type:plain?'text/csv':'application/json'}))
  a.download=plain?'pairs.csv':id+'.json'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
render()
try{
  const res=await fetch('./examples/courtyard.json')
  if(!res.ok)throw Error('example')
  example=parse(await res.text())
  if(!custom)reset()
  $('reset').disabled=false
}catch{
  $('error').textContent='Example unavailable. Edit records or reload. / 示例无法载入，请编辑记录或刷新。'
}
