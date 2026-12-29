import {readFileSync,statSync} from 'node:fs'
import {isDeepStrictEqual} from 'node:util'
import {solve,cycle} from './core.mjs'
import {parse,csv,pair,breakEven} from './formats.mjs'
import sample from './examples/courtyard.json' with {type:'json'}
function read(path){
  const stat=statSync(path)
  if(!stat.isFile()||stat.size>1048576)throw Error('Invalid file or too large')
  return new TextDecoder('utf8',{fatal:true}).decode(readFileSync(path))
}
try{
  const [cmd,...args]=process.argv.slice(2)
  if(!(cmd==='demo'&&!args.length||cmd==='verify'&&args.length===2||
       ['plan','csv'].includes(cmd)&&args.length===1))
    throw Error('demo | plan job.json | csv job.json | verify job.json report.json')
  const r=solve(cmd==='demo'?sample:parse(read(args[0])))
  if(cmd==='demo'){
    console.log('Minimum cost',r.cost,'Optimal orders',r.count)
    console.log('One cycle',cycle(r.job).join(' > '))
    for(const [a,b] of [['Wall','Floor'],['Floor','Wall'],['Silt','Fill']]){
      const p=pair(r,a,b)
      console.log(a,'before',b,'cost',p.cost,'optimal orders',p.count,'example',p.order.join(' '))
    }
    console.log('Silt before Fill ties at weight',breakEven(r,'Silt','Fill'))
  }else if(cmd==='csv')process.stdout.write(csv(r))
  else if(cmd==='plan')console.log(JSON.stringify(r))
  else{
    const raw=read(args[1]),saved=JSON.parse(raw)
    if(raw.trim()!==JSON.stringify(saved)||!isDeepStrictEqual(r,saved))throw Error('Report mismatch')
    console.log('Verified')
  }
}catch(e){
  console.error(e instanceof SyntaxError?'Invalid JSON':e.code?'Cannot read file':e.message)
  process.exitCode=1
}
