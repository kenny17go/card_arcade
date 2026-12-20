import * as go from './match.mjs'
export const key='go-academy.school.v1'
export const levels=['初級','進階','挑戰','幼幼班','入門','大師']
export const caps=[2,16,256,1,2,512]
export const budgets=[1200,3500,10000,800,1000,30000]
export function opponentPlan(level){return {visits:caps[level]??2,budget:budgets[level]??1200}}
export const empty=()=>({lessons:[],attempts:[],games:[]})
export function classify(board,sign,m){
 if(m==='pass'||m==='PASS')return '收官'
 const p=go.point(m)
 const next=board.makeMove(sign,p,{preventKo:true,preventSuicide:true,preventOverwrite:true})
 if(next.getCaptures(sign)>board.getCaptures(sign))return '提子'
 if(next.getLiberties(p).length===1)return '氣緊'
 if(board.getNeighbors(p).some(q=>board.get(q)===sign&&board.getLiberties(q).length===1))return '救棋'
 if(next.getNeighbors(p).some(q=>next.get(q)===-sign&&next.getLiberties(q).length===1))return '打吃'
 return board.signMap.flat().filter(Boolean).length<40?'布局':'攻守'
}
export const prompts={
 '收官':'先確認雙方是否還有需要補棋的地方。',
 '提子':'比較提子後的氣數，對手能否立刻反提？',
 '氣緊':'這手只剩一氣。先看對手提掉後，你有沒有反提或其他補償。',
 '救棋':'這手接觸到只剩一氣的己方棋串，看看接出後是否安全。',
 '打吃':'對方有棋串只剩一氣。想想對方會逃、反打還是棄子。',
 '布局':'比較這手照顧的角和邊，哪一邊還有發展空間？',
 '攻守':'先找雙方最薄弱的棋串，再比較連接和切斷的要點。'
}
export function addLesson(book,moves,actual,first,model,tag){
 const prev=book.lessons.find(x=>x.moves.join()===moves.join())
 const item={id:prev?.id||'p'+Date.now(),moves,actual,first,model,tag,due:Date.now(),streak:0}
 book.lessons=[item,...book.lessons.filter(x=>x!==prev)].slice(0,100)
 return item
}
export function record(book,item,id,hit,tag,model){
 const time=Date.now()
 book.attempts.push({id,time,hit,tag,model})
 book.attempts=book.attempts.slice(-500)
 if(item){
  item.streak=hit?item.streak+1:0
  item.due=time+86400000*[0,1,3,7,14,30][Math.min(5,item.streak)]
 }
}
export function overview(book){
 const a=book.attempts,counts=new Map()
 const rate=rows=>rows.length?Math.round(rows.filter(r=>r.hit).length*100/rows.length)+'%':'尚無'
 for(const r of a.slice(-30))if(!r.hit)counts.set(r.tag,(counts.get(r.tag)||0)+1)
 const top=[...counts].sort((a,b)=>b[1]-a[1])[0]
 const official=book.games.filter(x=>x.rated)
 return ['已練 '+a.length+' 次（保留最近 500 次）',
  '首選一致率　近 10 次 '+rate(a.slice(-10))+' · 前 10 次 '+rate(a.slice(-20,-10)),
  top?'近期不同選點最多　'+top[0]+'（'+top[1]+' 次）':'先選點再分析，就能累積練習紀錄。',
  '已完成 '+book.games.length+' 局 · 計分對局 '+official.length+' 局，玩家勝 '+official.filter(x=>x.lead*(x.human??1)>0).length+' 局',
  ...levels.map((l,i)=>{const rows=official.filter(x=>x.level===i);return rows.length?l+' · '+rows.filter(x=>x.lead*(x.human??1)>0).length+' 勝 / '+rows.length+' 局':''})
 ].filter(Boolean).join('\n')
}
export function validate(data,ids){
 const check=ok=>{if(!ok)throw Error('備份資料格式有誤')}
 const time=x=>Number.isSafeInteger(x)&&x>=0&&x<8640000000000000
 const model=m=>['B6','B28'].includes(m)
 const tag=t=>Object.hasOwn(prompts,t)
 const arr=(a,n)=>Array.isArray(a)&&a.length<=n
 check(data?.version===1)
 const {book,match,practice}=data
 check(arr(book.lessons,100)&&arr(book.games,200)&&arr(book.attempts,500))
 const seen=new Set()
 for(const x of book.lessons){
  check(/^p\d{1,17}$/.test(x.id)&&!seen.has(x.id)&&arr(x.moves,1000)&&time(x.due)&&Number.isInteger(x.streak)&&x.streak>=0&&tag(x.tag)&&model(x.model))
  seen.add(x.id)
  const s=x.moves.reduce(go.play,go.start())
  for(const m of [x.actual,x.first])go.play(s,m==='PASS'?'pass':m)
 }
 for(const x of book.attempts)check(time(x.time)&&typeof x.hit==='boolean'&&tag(x.tag)&&model(x.model)&&typeof x.id==='string')
 for(const x of book.games)check(time(x.time)&&typeof x.rated==='boolean'&&Number.isFinite(x.lead)&&[0,1,2,3,4,5].includes(x.level)&&model(x.model))
 if(match){
  check(arr(match.moves,1000)&&arr(match.dead,361))
  go.restore({getItem:()=>JSON.stringify(match)})
 }
 check(practice.records&&typeof practice.records==='object'&&!Array.isArray(practice.records)&&arr(practice.log,10)&&practice.log.every(v=>typeof v==='string'))
 for(const [id,r] of Object.entries(practice.records))check(ids.includes(id)&&typeof r.retry==='boolean'&&time(r.time)&&model(r.model))
 return data
}

// A single root evaluation can supply policy probabilities without child visits.
export function replies(list,level,random=Math.random){
 const searched=list.filter(x=>x.visits>0)
 const policy=list.filter(x=>Number.isFinite(x.probability)&&x.probability>0)
 const base=searched.length?searched:policy
 if(!base.length||![3,4].includes(level)||base[0].move.toLowerCase()==='pass')return base
 const pool=policy.filter(x=>x.move.toLowerCase()!=='pass').slice(0,level===3?8:3)
 if(pool.length<2)return base
 const weights=pool.map(x=>x.probability**(level===3?0.25:0.75))
 let roll=random()*weights.reduce((a,b)=>a+b,0)
 const pick=pool.find((_,i)=>(roll-=weights[i])<0)??pool[0]
 return [pick,...base.filter(x=>x!==pick)]
}
