// V0.6 practice rules. Replay from moves, never trust a persisted board.
import {GoBoard} from './board.js'
const cols='ABCDEFGHJKLMNOPQRST'
export const slot='go-academy.match.v1'
export const isLocal=s=>s.settings?.local===true
export const isWatch=s=>Array.isArray(s.settings?.watch)
export function watchGame(black=0,white=0,model='B6'){
 return {...start(),settings:{watch:[black,white],human:1,rated:false,level:black,model}}
}
export const opponentLevel=s=>isWatch(s)?s.settings.watch[s.turn===1?0:1]:s.settings?.level
export function localGame(){
 return {...start(),settings:{local:true,human:1,rated:false,level:3,model:'B6'}}
}
export function start(){
 return {board:new GoBoard(Array.from({length:19},()=>Array(19).fill(0))),
  moves:[],turn:1,phase:'play',dead:[],clock:[0,0]}
}
export function point(move){
 if(typeof move!=='string'||! /^[A-HJ-T]([1-9]|1[0-9])$/.test(move))throw Error('座標無效')
 return [cols.indexOf(move[0]),19-Number(move.slice(1))]
}
export function play(s,move){
 if(s.phase!=='play')throw Error('請先處理終局')
 let board
 if(move==='pass'){
  board=s.board.clone()
  board._koInfo={sign:0,vertex:[-1,-1]}
 }else{
  board=s.board.makeMove(s.turn,point(move),{preventKo:true,preventSuicide:true,preventOverwrite:true})
 }
 return {...s,board,turn:-s.turn,moves:[...s.moves,move],dead:[],
  phase:move==='pass'&&s.moves.at(-1)==='pass'?'review':'play'}
}
export function toggle(s,move){
 if(s.phase!=='review')throw Error('尚未進入死子確認')
 const p=point(move)
 if(!s.board.get(p))throw Error('請選棋子')
 const dead=new Set(s.dead)
 const remove=dead.has(move)
 for(const [x,y] of s.board.getChain(p)){
  const m=cols[x]+(19-y)
  if(remove)dead.delete(m)
  else dead.add(m)
 }
 return {...s,dead:[...dead]}
}
export function score(s){
 if(!['review','finished'].includes(s.phase))throw Error('尚未進入死子確認')
 const b=s.board.clone()
 for(const m of s.dead)b.set(point(m),0)
 const seen=new Set(),area=[0,0,0]
 for(let y=0;y<19;y++)for(let x=0;x<19;x++){
  const sign=b.get([x,y])
  if(sign){area[sign+1]++;continue}
  if(seen.has(y*19+x))continue
  const region=[[x,y]],colors=new Set()
  seen.add(y*19+x)
  for(const p of region)for(const q of b.getNeighbors(p)){
   const c=b.get(q),id=q[1]*19+q[0]
   if(c)colors.add(c)
   else if(!seen.has(id)){seen.add(id);region.push(q)}
  }
  area[colors.size===1?[...colors][0]+1:1]+=region.length
 }
 return {black:area[2],white:area[0]+7.5,neutral:area[1],lead:area[2]-area[0]-7.5}
}
export function resume(s){
 if(s.phase!=='review')throw Error('尚未停兩手')
 return {...s.moves.slice(0,-2).reduce(play,start()),...(s.settings?{settings:s.settings}:{}),clock:s.clock}
}
export function save(s,storage=localStorage){
 storage.setItem(slot,JSON.stringify({v:1,moves:s.moves,dead:s.dead,finished:s.phase==='finished',settings:s.settings,clock:s.clock,resigned:s.resigned}))
}
export function restore(storage=localStorage){
 const raw=storage.getItem(slot)
 if(raw===null)return start()
 const data=JSON.parse(raw)
 if(data?.v!==1||!Array.isArray(data.moves)||!Array.isArray(data.dead))throw Error('存檔格式不符')
 let s=data.moves.reduce(play,start())
 const marked=new Set(data.dead)
 for(const m of marked)if(!s.dead.includes(m))s=toggle(s,m)
 if(s.dead.length!==marked.size)throw Error('死子標記不完整')
 if(data.settings){
  const {level,rated,model,human=1}=data.settings
  if(![0,1,2,3,4,5].includes(level)||typeof rated!=='boolean'||!['B6','B28'].includes(model))throw Error('無效對局設定')
  if(![1,-1].includes(human))throw Error('無效執棋設定')
  if(data.settings.local!==undefined&&(![true,false].includes(data.settings.local)||rated&&data.settings.local))throw Error('無效雙人設定')
  s.settings={level,rated,model,human,...(data.settings.local?{local:true}:{})}
  const {watch}=data.settings
  if(watch!==undefined){
   if(rated||data.settings.local||!Array.isArray(watch)||watch.length!==2||!watch.every(i=>Number.isInteger(i)&&i>=0&&i<=5))throw Error('無效觀摩設定')
   s.settings.watch=watch
  }
 }
 if(data.clock!==undefined){if(!Array.isArray(data.clock)||data.clock.length!==2||!data.clock.every(x=>Number.isFinite(x)&&x>=0))throw Error('無效計時');s.clock=data.clock}
 if(data.resigned!==undefined){if(![1,-1].includes(data.resigned)||!data.finished||s.phase!=='play')throw Error('無效認輸');return resign(s,data.resigned)}
 return data.finished===true?settle(s):s
}
export function resign(s,color){
 if(s.phase!=='play'||![1,-1].includes(color))throw Error('無法認輸')
 return {...s,phase:'finished',resigned:color}
}
export function settle(s){
 if(s.phase!=='review')throw Error('尚未確認死子')
 return {...s,phase:'finished'}
}
export function rewind(s){
 if(s.phase!=='play'||!s.moves.length)throw Error('無法悔棋')
 const n=s.moves.slice(0,!isLocal(s)&&s.turn===(s.settings?.human??1)?-2:-1).reduce(play,start())
 return {...n,...(s.settings?{settings:s.settings}:{}),clock:s.clock}
}
export function sgf(s){
 const coord=m=>point(m).map(x=>String.fromCharCode(97+x)).join('')
 let header='(;GM[1]FF[4]CA[UTF-8]AP[GoAcademy:1.0]SZ[19]KM[7.5]PB['+(isWatch(s)?'AI Black':isLocal(s)?'Black':s.settings?.human===-1?'AI':'Player')+']PW['+(isWatch(s)?'AI White':isLocal(s)?'White':s.settings?.human===-1?'Player':'AI')+']'
 if(s.resigned)header+='RE['+(s.resigned===1?'W':'B')+'+R]'
 else if(s.phase==='finished'){
  const {lead}=score(s)
  header+='RE['+(lead>0?'B':'W')+'+'+Math.abs(lead)+']'
 }
 return header+s.moves.map((m,i)=>';'+(i%2?'W':'B')+'['+(m==='pass'?'':coord(m))+']').join('')+
 (s.dead.length?'MA'+s.dead.map(m=>'['+coord(m)+']').join(''):'')+')'
}
