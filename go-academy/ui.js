import {GoBoard} from './board.js'
import * as models from './models.js'
const $=id=>document.getElementById(id),canvas=document.querySelector('canvas'),c=canvas.getContext('2d')
const cols='ABCDEFGHJKLMNOPQRST',xy=m=>[cols.indexOf(m[0]),19-Number(m.slice(1))]
const rules={preventSuicide:true,preventOverwrite:true,preventKo:true}
const key='go-academy.practice.v1',budget=10000
let records={},log=[],board,moves,pick,list=[],worker,timer,latest,start,loadTime,controller,busy=false,ready=false
try{({records,log}=JSON.parse(localStorage.getItem(key))||{records,log})}catch{}
function stats(){
 $('stats').textContent='已練習 '+Object.keys(records).length+' / 12 題 · 待複習 '+pending().length+' 題'
 $('log').textContent=log.join('\n')||'尚無分析紀錄'
 try{localStorage.setItem(key,JSON.stringify({records,log}))}catch{$('stats').textContent+=' · 無法存檔'}
}
const pending=()=>Object.keys(records).filter(k=>records[k].retry).sort((a,b)=>records[a].time-records[b].time)
function draw(){
 c.fillStyle='#eac184';c.fillRect(0,0,1200,1200)
 c.textAlign='center';c.textBaseline='middle';c.font='29px system-ui'
 c.fillStyle=c.strokeStyle='#604120';c.lineWidth=2
 for(let i=0;i<19;i++){
  const t=60+i*60
  c.fillText(cols[i],t,23);c.fillText(19-i,26,t)
  c.beginPath();c.moveTo(60,t);c.lineTo(1140,t);c.moveTo(t,60);c.lineTo(t,1140);c.stroke()
 }
 const dot=(x,y,r,color,ring=false)=>{
  c.beginPath();c.arc(x,y,r,0,Math.PI*2)
  if(ring){c.lineWidth=7;c.strokeStyle=color;c.stroke()}else{c.fillStyle=color;c.fill()}
 }
 board.signMap.forEach((row,j)=>row.forEach((s,i)=>{
  const x=60+i*60,y=60+j*60,m=cols[i]+(19-j)
  if(i%6===3&&j%6===3)dot(x,y,7,'#523319')
  if(s){
   const g=c.createRadialGradient(x-10,y-12,1,x,y,31)
   g.addColorStop(0,s===1?'#575958':'#fff');g.addColorStop(1,s===1?'#090b0b':'#dbd6c9')
   dot(x,y+3,29,'#0003');dot(x,y,29,g)
   if(m===moves.at(-1)?.[1])dot(x,y,14,'#e45837',true)
  }
  if(game&&!studying()&&state.dead.includes(m))dot(x,y,19,'#c33',true)
  const n=list.findIndex(a=>a.move===m)
  if(n>=0){dot(x,y,23,n?'#385679':'#0f554a');c.fillStyle='white';c.fillText(n+1,x,y)}
  if(m===pick)dot(x,y,29,'#009763',true)
 }))
}
function choose(m){
 pick=m
 $('pick').textContent=m?'我的選點　'+m+'　·　再點可改選':'按住滑動看座標，放開選點，可再改選。'
 draw()
}
const lens=$('lens')
let pointer=null
function preview(e){
 if(pointer!==e.pointerId)return
 const r=canvas.getBoundingClientRect()
 const x=Math.round((e.clientX-r.left)*20/r.width)-1,y=Math.round((e.clientY-r.top)*20/r.height)-1
 lens.hidden=x<0||x>18||y<0||y>18
 if(lens.hidden)return
 lens.textContent=cols[x]+(19-y)+(board.get([x,y])?' 已有棋子':'')
 lens.style.left=Math.max(6,Math.min(innerWidth-lens.offsetWidth-6,e.clientX-lens.offsetWidth/2))+'px'
 lens.style.top=(e.clientY<95?e.clientY+40:e.clientY-90)+'px'
}
canvas.onpointerdown=e=>{
 if(busy||(!game&&list.length)||!e.isPrimary||e.button!==0)return
 pointer=e.pointerId;canvas.setPointerCapture(pointer);preview(e)
}
canvas.onpointermove=preview
canvas.onlostpointercapture=canvas.onpointercancel=()=>{pointer=null;lens.hidden=true}
canvas.onpointerup=e=>{
 if(pointer!==e.pointerId)return
 pointer=null;lens.hidden=true
 if(busy||(!game&&list.length))return
 const r=canvas.getBoundingClientRect(),x=Math.round((e.clientX-r.left)*20/r.width)-1,y=Math.round((e.clientY-r.top)*20/r.height)-1
 if(x<0||y<0||x>18||y>18)return
 if(game){selectMove(cols[x]+(19-y));return}
 try{board.makeMove(moves.length%2?-1:1,[x,y],rules);choose(cols[x]+(19-y))}
 catch{$('pick').textContent='這裡不能下，請重新選點。';pick=null;draw()}
}
function reset(){
 if(game)return renderGame()
 moves=positions.find(p=>p.id===$('turn').value).moves
 board=new GoBoard(Array.from({length:19},()=>Array(19).fill(0)))
 for(const [color,m] of moves)board=board.makeMove(color==='B'?1:-1,xy(m),rules)
 $('info').textContent=moves.length%2?'輪白':'輪黑'
 list=[];$('result').textContent='';choose(null)
 if(ready)$('status').textContent=$('model').value+' 已就緒'
}
function lock(value){
 busy=value
 $('mode').disabled=value
 if(game)gameButtons()
 for(const id of ['turn','next','retry','review','model','install','remove'])$(id).disabled=value
 $('remove').disabled=value||!canRemove
 if(game)return
 $('run').disabled=value||list.length>0
 $('run').textContent=ready?'看老師建議':'重新載入'
}
function stop(){
 clearTimeout(timer);worker?.terminate();worker=null;ready=false
}
function fail(msg){
 stop();lock(false);$('status').textContent=msg
}
const seconds=t=>(t/1000).toFixed(2)+' 秒'
async function init(){
 stop();reset();lock(true)
 const model=$('model').value,t=performance.now()
 $('status').textContent='載入 '+model+'…'
 try{
  const buffer=await models.load(model)
  const w=worker=new Worker('./timed.js',{type:'module'})
  timer=setTimeout(()=>fail('載入逾時，請重試'),60000)
  w.onerror=e=>{if(worker===w)fail(e.message||'引擎無法啟動')}
  w.onmessage=({data:d})=>{
   if(worker!==w)return
   if(d.ready){
    clearTimeout(timer);ready=true;loadTime=seconds(performance.now()-t)
    $('status').textContent=model+' 已就緒 · 載入 '+loadTime;lock(false);if(whiteToPlay())$('run').click();return
   }
   if(d.error)return fail(d.error)
   if(d.n>0&&Number.isFinite(d.lead)&&Number.isFinite(d.win)&&d.list?.some(a=>a.visits>0))latest=d
   if(d.done)finish(false)
   else $('status').textContent=model+' 分析中 · '+d.n+' 次搜尋'
  }
  w.postMessage({buffer},[buffer])
 }catch(e){fail(String(e))}
}
function localShape(move){
 const point=xy(move),sign=moves.length%2?-1:1
 if(move.toLowerCase()==='pass'||!board.has(point))return '停一手'
 const after=board.makeMove(sign,point,rules)
 const libs=after.getLiberties(point).length,taken=after.getCaptures(sign)-board.getCaptures(sign)
 return move+' 落子後，這串棋有 '+libs+' 氣'+(taken?'，提掉 '+taken+' 子':'')+(libs===1?'。只剩一氣，留意對方提子。':'。')
}
function finish(cut){
 clearTimeout(timer)
 if(cut)stop()
 if(!latest)return fail('未取得有效候選，請重試')
 if(whiteToPlay())return reply()
 const {n,win,lead}=latest
 list=latest.list.filter(a=>a.visits>0).slice(0,3)
 const elapsed=seconds(performance.now()-start),id=game?moves.length:$('turn').value,model=$('model').value
 const summary=model+' · 載入 '+loadTime+' · 分析 '+elapsed+' · '+n+' 次搜尋'+(cut?'（限時截取）':'')
 $('status').textContent=summary
 const rate=win>=0&&win<=1?(win*100).toFixed(1)+'%':'超出範圍'
 let lines=['黑勝率 '+rate+'　'+(lead>=0?'黑':'白')+'優 '+Math.abs(lead).toFixed(1)+' 目',...list.map((a,i)=>(i+1)+'　'+a.move+'　搜尋 '+a.visits+' 次')]
 if(pick){
  const rank=list.findIndex(a=>a.move===pick)
  lines.push(rank===0?'與首選相同。想想對手下一手會怎麼應？':(rank>0?'你的選點也在候選中。':'你的選點未列入本次候選，未必是失誤。')+'重試時比較 '+pick+' 和 '+list[0].move+'，哪一手能讓附近的棋連起來？')
  lines.push(localShape(pick))
  if(rank!==0)lines.push(localShape(list[0].move),'氣數只反映局部，還要考慮全盤攻守。')
  if(!game)records[id]={pick,model,first:list[0].move,retry:rank!==0,time:Date.now()}
 }
 if(game&&studying()){
  const actual=state.moves[cursor]
  lines.push('原局第 '+(cursor+1)+' 手 · '+(actual==='pass'?'停一手':actual))
  if(actual!=='pass'&&actual!==pick)lines.push(localShape(actual))
 }
 if(game&&!studying())lines.push('仍可自由選點，按確認才落子。')
 $('result').textContent=lines.join('\n')
 log.unshift(new Date().toLocaleTimeString('zh-TW')+' 第 '+id+' 手 · '+summary+' · '+list[0].move);log=log.slice(0,10)
 stats();draw();lock(false)
}
$('run').onclick=()=>{
 if(!ready)return init()

 latest=null;start=performance.now();lock(true);$('status').textContent='分析中…'
 timer=setTimeout(()=>finish(true),budget-250)
 worker.postMessage({moves,budget})
}
function change(id){$('turn').value=id;reset();lock(false)}
$('retry').onclick=$('turn').onchange=()=>change($('turn').value)
$('next').onclick=()=>change(positions[($('turn').selectedIndex+1)%positions.length].id)
$('review').onclick=()=>pending().length?change(pending()[0]):$('status').textContent='尚無待複習題目'
$('model').onchange=init
let canRemove=false
async function storage(){
 let v='',note='尚未安裝'
 try{v=await models.installed();if(v)note='已安裝 '+v+(v===models.version?'':' · 可更新')}
 catch{note='儲存無法讀取或校驗失敗'}
 canRemove=!!v||note.includes('失敗')
 $('model').options[1].disabled=v!==models.version
 $('storage').textContent=note
 $('install').textContent=v===models.version?'重新下載':'下載約 44 MB'
 try{const {quota,usage}=await navigator.storage.estimate();$('storage').textContent+=' · 可用約 '+Math.floor((quota-usage)/1e6)+' MB'}catch{}
}
$('install').onclick=async()=>{
 if(controller){controller.abort();return}
 lock(true);controller=new AbortController()
 $('install').disabled=false;$('install').textContent='取消下載'
 let error
 try{await models.install(s=>$('storage').textContent=s,controller.signal)}catch(e){error=e}
 controller=null;await storage()
 if(error){$('storage').textContent+=' · '+String(error);$('install').textContent='重試下載'}
 lock(false)
}
$('remove').onclick=async()=>{
 if(!confirm('移除本機 B28？練習紀錄會保留。'))return
 lock(true)
 try{await models.remove();await storage();$('model').value='B6';await init()}catch(e){$('storage').textContent=String(e);lock(false)}
}
document.onvisibilitychange=()=>{
 if(document.hidden&&busy&&ready&&!controller)fail('已中止背景分析，請重新載入')
}
$('copy').onclick=async()=>{
 const mode=navigator.standalone||matchMedia('(display-mode: standalone)').matches?'主畫面':'瀏覽器'
 const report=['Go Academy V0.6',mode,innerWidth+'×'+innerHeight,$('offline').textContent,$('storage').textContent,...log].join('\n')
 try{await navigator.clipboard.writeText(report);$('copy').textContent='已複製'}
 catch{$('log').textContent=report;$('copy').textContent='請長按紀錄複製'}
}
if('serviceWorker' in navigator){
 navigator.serviceWorker.register('./sw.js').then(()=>navigator.serviceWorker.ready).then(()=>$('offline').textContent='離線快取就緒').catch(()=>$('offline').textContent='快取失敗')
}else $('offline').textContent='無離線快取'
import * as match from './match.mjs'
let game=false,state=match.start(),broken=false,cursor=null
const studying=()=>cursor!==null
const whiteToPlay=()=>game&&!broken&&!studying()&&state.phase==='play'&&state.turn===-1
function gameButtons(){
 const review=state.phase==='review',finished=state.phase==='finished',white=state.turn===-1
 $('actions').hidden=studying()||broken
 $('timeline').hidden=!studying()
 $('confirmMove').hidden=finished
 $('confirmMove').disabled=busy||(!review&&(white||!pick))
 $('pass').hidden=finished
 $('pass').disabled=busy||(!review&&white)
 $('newGame').disabled=busy
 $('export').disabled=busy||broken||!state.moves.length
 $('undo').hidden=review||finished
 $('undo').disabled=busy||!state.moves.length
 $('replay').disabled=busy||!state.moves.length
 $('prev').disabled=busy||cursor===0
 $('forward').disabled=busy||cursor>=state.moves.length-1
 $('seek').disabled=$('back').disabled=busy
 $('confirmMove').textContent=review?'確認結算':'確認落子'
 $('pass').textContent=review?'恢復對弈':'停一手'
 $('run').hidden=(!studying()&&(review||finished))||broken
 $('run').disabled=busy
 $('run').textContent=!ready?'重載引擎':whiteToPlay()?'白棋應手':'看老師建議'
}
function renderGame(){
 const view=studying()?state.moves.slice(0,cursor).reduce(match.play,match.start()):state
 list=[];board=view.board;moves=view.moves.map((m,i)=>[i%2?'W':'B',m])
 choose(null)
 const ended=view.phase==='finished',review=view.phase==='review'
 const last=view.moves.at(-1)
 $('summary').textContent=(studying()?'回看 ':'已下 ')+moves.length+' 手 · '+(ended?'已結算':review?'終局確認':view.turn===1?'輪黑':'輪白')
 $('takes').textContent='提子　黑 '+board.getCaptures(1)+' · 白 '+board.getCaptures(-1)
 $('pick').textContent=broken?'存檔無法讀取，已保留原檔。':studying()?'可先試選下一手，再請老師分析。原局會保留。':ended?'棋局已保存，可回看或匯出。':review?'點選整串死子，紅圈標記。再點一次可取消。':view.turn===1?'選點後按確認落子。':'等待 AI 應手'
 if(last==='pass')$('pick').textContent='上一手停手。'+$('pick').textContent
 $('result').textContent=''
 if(review||ended){
  const {black,white,neutral,lead}=match.score(state)
  $('result').textContent='黑 '+black+' · 白 '+white+'（含貼目） · 中立 '+neutral+'\n'+(review?'試算 · ':'終局 · ')+(lead>0?'黑':'白')+'勝 '+Math.abs(lead)+' 目'
 }
 if(studying()){
  $('seek').max=state.moves.length-1;$('seek').value=cursor
 }
 gameButtons()
}
function commit(next){
 try{match.save(next)}catch{$('status').textContent='無法存檔，操作未生效。請檢查儲存空間。';return false}
 state=next;cursor=null;renderGame();return true
}
function selectMove(m){
 if(broken)return
 if(!studying()&&state.phase==='review'){
  try{commit(match.toggle(state,m))}catch{$('status').textContent='請點選棋子。'}
  return
 }
 if(!studying()&&(state.phase!=='play'||state.turn!==1))return
 try{
  board.makeMove(moves.length%2?-1:1,match.point(m),rules)
  choose(m)
 }catch{choose(null);$('pick').textContent='此點已有棋子、自殺或違反劫規則，請再選。'}
 gameButtons()
}
function human(m){
 if(!commit(match.play(state,m)))return
 if(state.phase==='review')$('status').textContent='雙方停手'
 else $('run').click()
}
function reply(){
 lock(false)
 for(const a of latest.list){
  if(!a.visits)continue
  const m=a.move.toLowerCase()==='pass'?'pass':a.move
  let next
  try{next=match.play(state,m)}catch{continue}
  if(commit(next)){
   const line=$('model').value+' 白棋 '+(m==='pass'?'停一手':m)+' · '+seconds(performance.now()-start)+' · '+latest.n+' 次搜尋'
   $('status').textContent=line
   log.unshift('對弈第 '+state.moves.length+' 手 · '+line);log=log.slice(0,10);stats()
  }
  return
 }
 fail('無合法應手，請重試')
}
$('confirmMove').onclick=()=>{
 if(state.phase==='review'){
  if(confirm($('result').textContent+'，確定結算？')&&commit(match.settle(state)))$('status').textContent='結算完成'
 }else if(pick)human(pick)
}
$('pass').onclick=()=>{
 if(state.phase==='review'){
  if(commit(match.resume(state))){
   $('status').textContent='已撤回兩次停手'
   if(whiteToPlay())$('run').click()
  }
 }else if(confirm('確定停一手？'))human('pass')
}
$('undo').onclick=()=>{
 if(confirm('回到你上次落子前？')&&commit(match.rewind(state)))$('status').textContent='已悔棋'
}
$('newGame').onclick=()=>{
 if(!confirm('新局會取代目前棋局。確定開始？'))return
 if(commit(match.start())){broken=false;renderGame();$('status').textContent='新局已就緒'}
}
$('export').onclick=()=>{
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([match.sgf(state)],{type:'application/x-go-sgf'}))
 a.download='GoAcademy-'+Date.now()+'.sgf';document.body.append(a);a.click();a.remove()
 setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
function seek(n){
 cursor=n;renderGame()
 $('status').textContent=studying()?'回看不改寫對局':'已返回原局'
 if(whiteToPlay()&&ready)$('run').click()
}
$('replay').onclick=()=>seek(Math.max(0,state.moves.length-2))
$('seek').oninput=e=>seek(Number(e.target.value))
$('prev').onclick=()=>seek(cursor-1)
$('forward').onclick=()=>seek(cursor+1)
$('back').onclick=()=>seek(null)
$('mode').onclick=()=>{
 game=!game;cursor=null
 $('mode').textContent=game?'選點練習':'人機對弈'
 $('game').hidden=$('more').hidden=!game
 for(const el of [$('turn').parentElement,document.querySelector('aside>small'),$('retry'),$('stats'),$('review')])el.hidden=game
 $('run').hidden=false
 if(game){
  try{state=match.restore();broken=false}catch{broken=true;state=match.start()}
 }
 reset();lock(false)
 $('status').textContent=$('model').value+(ready?' 已就緒':' 待載入')
 if(whiteToPlay()&&ready)$('run').click()
}

lock(true)
const positions=(await (await fetch('./positions')).text()).trim().split('\n').map(s=>JSON.parse(s))
for(const p of positions)$('turn').add(new Option('第 '+p.id+' 手後',p.id))
$('turn').value='76';stats();await storage();await init()
