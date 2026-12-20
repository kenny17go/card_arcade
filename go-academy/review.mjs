// One review at a time. The caller releases its playing Worker first.
import {load} from './models.js'
import {play,start} from './match.mjs'
import {classify} from './academy.mjs'
export const cacheKey='go-academy.review.v1'
export const label=m=>m==='pass'?'停手':m
export const indices=(moves,human=1)=>moves.flatMap((m,i)=>i%2===(human===1?0:1)&&m!=='pass'?[i]:[])
export const ranked=rows=>rows.filter(r=>Number.isFinite(r.gap)&&r.gap>0).sort((a,b)=>b.gap-a.gap||a.i-b.i)
export const targets=rows=>ranked(rows).slice(0,3)
export function previous(moves,human=1){
 try{
  const report=JSON.parse(localStorage.getItem(cacheKey))
  if(report?.key===(human===1?'':'W:')+moves.join(',')&&Array.isArray(report.rows)&&report.rows.every((r,j)=>r.i===indices(moves,human)[j]&&r.actual===moves[r.i]))return report
 }catch{}
 return {key:(human===1?'':'W:')+moves.join(','),rows:[]}
}
export function save(report){
 try{localStorage.setItem(cacheKey,JSON.stringify(report));return true}catch{return false}
}
export function compute(i,actual,best,tag,root,played,alternative){
 const row={i,actual,best,tag,n:root.n,gap:null}
 if(actual===best)return {...row,gap:0}
 if(!played||!alternative||played.n!==alternative.n||played.n<2||
  ![played.lead,alternative.lead].every(x=>Number.isFinite(x)&&Math.abs(x)<=368.5))return row
 // Both post-move scores use Black's perspective. Compare the same search effort.
 return {...row,gap:Number(((alternative.lead-played.lead)*(i%2?-1:1)).toFixed(1)),pair:played.n,
  played:played.lead,alternative:alternative.lead}
}
export async function examine(moves,i,ask,model){
 const prefix=moves.slice(0,i),actual=moves[i],s=prefix.reduce(play,start())
 const history=prefix.map((m,k)=>[k%2?'W':'B',m])
 const root=await ask(history,model==='B6'?4:3)
 const first=root.list.find(x=>x.visits>0)
 if(!first||!Number.isFinite(root.lead))throw Error('搜尋不足，未取得有效候選')
 const best=first.move==='PASS'?'pass':first.move
 const tag=classify(s.board,s.turn,actual)
 const candidate=play(s,best)
 if(best===actual||candidate.phase==='review')return compute(i,actual,best,tag,root)
 const after=await ask([...history,[i%2?'W':'B',actual]],2)
 const other=await ask([...history,[i%2?'W':'B',best]],2)
 return compute(i,actual,best,tag,root,after,other)
}
export async function scan(moves,report,deep,signal,progress,human=1){
 let w
 function request(data,transfer=[]){
  return new Promise((resolve,reject)=>{
   signal.throwIfAborted()
   const timer=setTimeout(()=>finish(null,Error('引擎逾時，請續跑')),data.buffer?60000:10000)
   const cancel=()=>finish(null,Error('已暫停'))
   function finish(value,error){
    clearTimeout(timer);signal.removeEventListener('abort',cancel)
    w.onmessage=w.onerror=null
    if(error)reject(error);else resolve(value)
   }
   signal.addEventListener('abort',cancel,{once:true})
   w.onerror=e=>finish(null,Error(e.message||'引擎失敗'))
   w.onmessage=({data:r})=>{
    if(r.error)finish(null,Error(r.error))
    else if(r.ready||r.done)finish(r)
   }
   w.postMessage(data,transfer)
  })
 }
 const ask=(moves,visits)=>request({moves,visits,budget:10000})
 async function open(model){
  w?.terminate()
  signal.throwIfAborted()
  progress('載入 '+model)
  const buffer=await load(model)
  signal.throwIfAborted()
  w=new Worker('./timed.js',{type:'module'})
  await request({buffer},[buffer])
 }
 try{
  const todo=indices(moves,human).slice(report.rows.length)
  if(todo.length)await open('B6')
  for(const i of todo){
   progress('B6 掃描第 '+(i+1)+' 手')
   const row=await examine(moves,i,ask,'B6')
   signal.throwIfAborted()
   report.rows.push(row);progress('已分析第 '+(i+1)+' 手')
  }
  const check=targets(report.rows).filter(r=>!r.deep)
  if(deep&&check.length){
   await open('B28')
   for(const row of check){
    progress('B28 複查第 '+(row.i+1)+' 手')
    const result=await examine(moves,row.i,ask,'B28')
    signal.throwIfAborted()
    row.deep=result;progress('已複查第 '+(row.i+1)+' 手')
   }
  }
 }finally{w?.terminate()}
}
