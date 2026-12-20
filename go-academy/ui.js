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
const displayKey='go-academy.display.v1'
let display={sound:true,coordinates:true,numbers:false},audio
try{const saved=JSON.parse(localStorage.getItem(displayKey));for(const k of Object.keys(display))if(typeof saved?.[k]==='boolean')display[k]=saved[k]}catch{}
for(const k of Object.keys(display)){
 $(k).checked=display[k]
 $(k).onchange=()=>{display[k]=$(k).checked;try{localStorage.setItem(displayKey,JSON.stringify(display))}catch{}if(board)draw()}
}
function unlockAudio(){
 if(!display.sound)return
 try{audio??=new (window.AudioContext||window.webkitAudioContext)();if(audio.state==='suspended')audio.resume().catch(()=>{})}catch{}
}
document.addEventListener('pointerdown',unlockAudio,{passive:true})
document.addEventListener('keydown',unlockAudio)
function stoneSound(){
 if(!display.sound||audio?.state!=='running')return
 try{
 const t=audio.currentTime,b=audio.createBuffer(1,Math.ceil(audio.sampleRate*.065),audio.sampleRate),d=b.getChannelData(0)
 for(let i=0;i<d.length;i++)d[i]=(Math.random()*2-1)*Math.exp(-i/(audio.sampleRate*.009))
 const s=audio.createBufferSource(),f=audio.createBiquadFilter(),g=audio.createGain()
 s.buffer=b;f.type='bandpass';f.frequency.value=1300;f.Q.value=.8;g.gain.value=.28
 s.connect(f).connect(g).connect(audio.destination);s.start(t)
 }catch{}
}
function draw(){
 c.fillStyle='#eac184';c.fillRect(0,0,1200,1200)
 c.textAlign='center';c.textBaseline='middle';c.font='29px system-ui'
 c.fillStyle=c.strokeStyle='#604120';c.lineWidth=2
 for(let i=0;i<19;i++){
  const t=60+i*60
  if(display.coordinates){c.fillText(cols[i],t,23);c.fillText(19-i,26,t)}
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
   if(display.numbers){const n=moves.findLastIndex(a=>a[1]===m)+1;if(n){c.fillStyle=s===1?'white':'#252525';c.font='24px system-ui';c.fillText(n,x,y);c.font='29px system-ui'}}
   if(m===moves.at(-1)?.[1])dot(x,y,display.numbers?25:14,'#e45837',true)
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
 if(busy||variation||(!game&&list.length)||!e.isPrimary||e.button!==0)return
 pointer=e.pointerId;canvas.setPointerCapture(pointer);preview(e)
}
canvas.onpointermove=preview
canvas.onlostpointercapture=canvas.onpointercancel=()=>{pointer=null;lens.hidden=true}
canvas.onpointerup=e=>{
 if(pointer!==e.pointerId)return
 pointer=null;lens.hidden=true
 if(busy||variation||(!game&&list.length))return
 const r=canvas.getBoundingClientRect(),x=Math.round((e.clientX-r.left)*20/r.width)-1,y=Math.round((e.clientY-r.top)*20/r.height)-1
 if(x<0||y<0||x>18||y>18)return
 if(game){selectMove(cols[x]+(19-y));return}
 try{board.makeMove(moves.length%2?-1:1,[x,y],rules);choose(cols[x]+(19-y))}
 catch{$('pick').textContent='這裡不能下，請重新選點。';pick=null;draw()}
}
function reset(){
 clearStudy()
 if(game)return renderGame()
 $('origin').textContent=lesson?'我的收藏 · '+lesson.tag+' · 第 '+(lesson.moves.length+1)+' 手':'OGS 58758330　19 路 · 面積計分 · 貼 7.5 目'
 if(lesson){if(!$('custom')){const opt=new Option('個人題目','custom');opt.id='custom';opt.disabled=true;$('turn').add(opt)}$('turn').value='custom'}else $('custom')?.remove()
 moves=lesson?lesson.moves.map((m,i)=>[i%2?'W':'B',m]):positions.find(p=>p.id===$('turn').value).moves
 board=new GoBoard(Array.from({length:19},()=>Array(19).fill(0)))
 board=moves.map(m=>m[1]).reduce(match.play,match.start()).board
 $('info').textContent=moves.length%2?'輪白':'輪黑'
 list=[];$('result').textContent='';choose(null)
 if(ready)$('status').textContent=$('model').value+' 已就緒'
}
function lock(value){
 busy=value
 if(!value&&document.body.classList.contains("landing"))refreshLobby()
 for(const id of ["home","watchNow","localPlay","lobbyNew","playNow","practiceNow","journal"])$(id).disabled=value||!!variation
 showReport()
 for(const id of ['keep','line','daily','openItem','forget','backup','restore'])$(id).disabled=value
 if(variation){
  for(const id of ['mode','turn','next','retry','review','model','install','remove','confirmMove','pass','undo','newGame','run','replay','seek','back','prev','forward','daily','openItem','forget','rated','level'])$(id).disabled=true
  return
 }
 $('mode').disabled=value
 for(const id of ['turn','next','retry','review','model','install','remove'])$(id).disabled=value
 $('remove').disabled=value||!canRemove
 if(game){gameButtons();return}
 $('run').disabled=value||list.length>0
 $('run').textContent=ready?'看老師建議':'重新載入'
}
function stop(){
 clearTimeout(timer);worker?.terminate();worker=null;ready=false
}
function fail(msg){
 if(watching())pauseWatch()
 evaluating=false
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
    $('status').textContent=model+' 已就緒 · 載入 '+loadTime;lock(false);if(aiToPlay())$('run').click();return
   }
   if(d.error)return fail(d.error)
   if(d.n>0&&Number.isFinite(d.lead)&&Number.isFinite(d.win)&&(d.list?.some(a=>a.visits>0)||(d.done&&aiToPlay()&&!variation&&!evaluating&&d.list?.some(a=>a.probability>0))))latest=d
   if(d.done)finish(false)
   else $('status').textContent='思考中…'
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
let evaluating=false
function finish(cut){
 clearTimeout(timer)
 if(cut)stop()
 if(!latest){evaluating=false;return fail('未取得有效候選，請重試')}
 if(evaluating){
  evaluating=false
  const {win,lead,n}=latest
  if(!Number.isFinite(win)||win<0||win>1||!Number.isFinite(lead))return fail('局勢分析資料不足')
  const p=win*100
  $('evaluation').hidden=false
  $('evaluation').textContent='黑 '+p.toFixed(1)+'% · 白 '+(100-p).toFixed(1)+'% · '+(lead>=0?'黑':'白')+'優 '+Math.abs(lead).toFixed(1)+' 目'+(n<8?'（搜尋量少，僅供參考）':'（AI 估計）')
  $('status').textContent='局勢分析完成';lock(false);return
 }
 if(variation){
  list=latest.list.filter(a=>a.visits>0).slice(0,3)
  $('result').textContent='可能回應 · '+list.map(a=>a.move).join('、')+'\n'+localShape(list[0].move)
  $('status').textContent=$('model').value+' · 試走分析 '+seconds(performance.now()-start)
  draw();lock(false);return
 }
 if(aiToPlay())return reply()
 const {n,win,lead}=latest
 list=latest.list.filter(a=>a.visits>0).slice(0,3)
 const elapsed=seconds(performance.now()-start),id=game?moves.length:lesson?.id||$('turn').value,model=$('model').value
 const summary=model+' · 載入 '+loadTime+' · 分析 '+elapsed+' · '+n+' 次搜尋'+(cut?'（限時截取）':'')
 $('status').textContent=summary
 const rate=win<0||win>1?'超出範圍':win<0.0005?'<0.1%':win>0.9995?'>99.9%':(win*100).toFixed(1)+'%'
 let lines=['黑勝率估計 '+rate+'　'+(lead>=0?'黑':'白')+'優 '+Math.abs(lead).toFixed(1)+' 目',...list.map((a,i)=>(i+1)+'　'+a.move+'　搜尋 '+a.visits+' 次')]
 if(n<8)lines.push('本次搜尋量少，候選順位與勝率可能大幅變動。')
 if(pick){
  const rank=list.findIndex(a=>a.move===pick)
  lines.push(rank===0?'與首選相同。想想對手下一手會怎麼應？':(rank>0?'你的選點也在候選中。':'你的選點未列入本次候選，未必是失誤。')+'重試時比較 '+pick+' 和 '+list[0].move+'，哪一手能讓附近的棋連起來？')
  lines.push(localShape(pick))
  if(rank!==0)lines.push(localShape(list[0].move),'氣數只反映局部，還要考慮全盤攻守。')
  if(!game){
   const tag=academy.classify(board,moves.length%2?-1:1,pick)
   academy.record(book,lesson,id,rank===0,tag,model)
   updateBook()
  }
  if(!game&&!lesson)records[id]={pick,model,first:list[0].move,retry:rank!==0,time:Date.now()}
 }
 const actualMove=studying()?state.moves[cursor]:pick||lesson?.actual||list[0].move
 const tag=academy.classify(board,moves.length%2?-1:1,actualMove)
 lines.push(tag+' · '+academy.prompts[tag])
 if(lesson)lines.push('收藏時的選點 '+lesson.actual+' · '+lesson.model+' 首選 '+lesson.first)
 $('lessonTools').hidden=false;$('line').hidden=list[0].move==='PASS'||!ready
 if(game&&studying()){
  const actual=state.moves[cursor]
  lines.push('原局第 '+(cursor+1)+' 手 · '+(actual==='pass'?'停一手':actual))
  if(actual!=='pass'&&actual!==pick)lines.push(localShape(actual))
 }
 if(game&&!studying())lines.push('仍可自由選點，按確認才落子。')
 if(game&&studying()){
  const actual=state.moves[cursor].toUpperCase()
  const best=list[0],played=latest.list.find(x=>x.move===actual&&x.visits>0)
  if(actual===best.move)lines.push('原局與首選相同。')
  else if(played&&[played.scoreLead,best.scoreLead].every(Number.isFinite)&&Math.min(played.visits,best.visits)>=3){
   const diff=(best.scoreLead-played.scoreLead)*(cursor%2?-1:1)
   lines.push('行棋方視角 · 首選相對原局 '+(diff>=0?'+':'')+diff.toFixed(1)+' 目（搜尋估值，非確定損失）')
  }else lines.push('兩手的搜尋資料不足，暫不比較目差。')
 }
 $('result').textContent=lines.join('\n')
 log.unshift(new Date().toLocaleTimeString('zh-TW')+' 第 '+id+' 手 · '+summary+' · '+list[0].move);log=log.slice(0,10)
 stats();draw();lock(false)
}
$('evaluate').onclick=()=>{
 if(busy||!ready||rated()||aiToPlay()||studying()||state.phase!=='play')return
 evaluating=true;$('evaluation').hidden=true;$('run').onclick()
}
$('run').onclick=()=>{
 if(!ready)return init()

 latest=null;start=performance.now();lock(true);$('status').textContent='思考中…'
 const opponent=aiToPlay()&&!evaluating&&!variation
 const level=match.opponentLevel(state)??settings().level
 const plan=opponent?academy.opponentPlan(level):{visits:256,budget}
 const visits=plan.visits,moveBudget=plan.budget
 // Allow the worker to finish its current inference rather than unloading the model at the soft deadline.
 timer=setTimeout(()=>finish(true),opponent?Math.max(10000,moveBudget+2000):budget-250)
 worker.postMessage({moves,budget:moveBudget,visits})
}
function change(id){lesson=null;$('turn').value=id;reset();lock(false)}
$('retry').onclick=()=>{reset();lock(false)}
$('turn').onchange=()=>change($('turn').value)
$('next').onclick=()=>change(positions[($('turn').selectedIndex+1)%positions.length].id)
$('review').onclick=()=>pending().length?change(pending()[0]):$('status').textContent='尚無待複習題目'
$('model').onchange=()=>{if(game&&!shared()&&!state.moves.length)state.settings=settings();init()}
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
 if(document.hidden&&watching()&&(pendingWatch||autoplay)){
  pauseWatch();$('status').textContent='已暫停';return
 }
 if(document.hidden&&scanning){scanning.abort();return}
 if(document.hidden&&busy&&ready&&!controller)fail('已中止背景分析，請重新載入')
}
$('copy').onclick=async()=>{
 const mode=navigator.standalone||matchMedia('(display-mode: standalone)').matches?'主畫面':'瀏覽器'
 const report=['Go Academy V1.1.8',mode,innerWidth+'×'+innerHeight,$('offline').textContent,$('storage').textContent,...log].join('\n')
 try{await navigator.clipboard.writeText(report);$('copy').textContent='已複製'}
 catch{$('log').textContent=report;$('copy').textContent='請長按紀錄複製'}
}
if('serviceWorker' in navigator){
 navigator.serviceWorker.register('./sw.js').then(()=>navigator.serviceWorker.ready).then(()=>$('offline').textContent='離線快取就緒').catch(()=>$('offline').textContent='快取失敗')
}else $('offline').textContent='無離線快取'
import * as match from './match.mjs'
let game=false,state=match.start(),broken=false,cursor=null
let clockAt=performance.now()
function clockTick(){
 const now=performance.now(),elapsed=now-clockAt;clockAt=now
 if(game&&(!watching()||pendingWatch)&&!broken&&!studying()&&state.phase==='play'&&!document.hidden&&!document.body.classList.contains('landing')&&!evaluating){state.clock??=[0,0];state.clock[state.turn===1?0:1]+=elapsed}
 const fmt=ms=>{const s=Math.floor(ms/1000);return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0')}
 $('clock').textContent='黑 '+fmt(state.clock?.[0]||0)+' · 白 '+fmt(state.clock?.[1]||0)
}
setInterval(clockTick,250)
const studying=()=>cursor!==null
const local=()=>game&&match.isLocal(state)
const watching=()=>game&&match.isWatch(state)
const shared=()=>local()||watching()
let autoplay=false,pendingWatch=false,watchTimer
function pauseWatch(){
 clearTimeout(watchTimer)
 autoplay=false
 const interrupt=pendingWatch&&ready&&busy
 if(interrupt)stop()
 pendingWatch=false
 if(interrupt)lock(false)
 else if(watching())gameButtons()
}
function requestWatch(){
 if(!watching()||broken||busy||studying()||state.phase!=='play'||document.hidden||document.body.classList.contains('landing'))return pauseWatch()
 pendingWatch=true
 $('run').onclick()
}
for(const id of ['blackAI','whiteAI']){
 for(const i of [3,4,0,1,2,5])$(id).add(new Option(academy.levels[i],String(i)))
 $(id).onchange=()=>{
  if(!watching()||busy||autoplay)return
  const watch=[Number($('blackAI').value),Number($('whiteAI').value)]
  const next={...state,settings:{...state.settings,watch,level:watch[0]}}
  if(!commit(next))gameButtons()
 }
}
$('autoPlay').onclick=()=>{
 if(autoplay||pendingWatch){pauseWatch();$('status').textContent='已暫停';return}
 autoplay=true;requestWatch()
}
$('stepAI').onclick=requestWatch

const humanColor=()=>local()?state.turn:(state.settings?.human??1)
const aiToPlay=()=>game&&!broken&&!studying()&&state.phase==='play'&&(watching()?pendingWatch:state.turn!==humanColor())
// Keep the original controls and handlers when moving between practice and play.
const panels=[
 ['config',[$('settings'),$('limits'),$('model'),$('secondary')]],
 ['rules',[$('colors'),$('secondary').querySelector('small'),document.querySelector('main section small')]],
 ['extras',[...document.querySelectorAll('aside>details'),$('offline')]]
].flatMap(([id,nodes])=>nodes.map(node=>{
 const slot=document.createComment(node.id)
 node.before(slot)
 return {id,node,slot}
}))
function setTable(active){
 document.body.classList.toggle('playing',active)
 $('secondary').hidden=!active
 for(const {id,node,slot} of panels){
  if(active)$(id).append(node)
  else slot.after(node)
 }
}
const modelLabel=document.createElement('label')
modelLabel.htmlFor='model'
modelLabel.textContent='AI 模型'
$('options').onclick=()=>{
 if(watching())pauseWatch()
 $('model').before(modelLabel)
 $('prefs').showModal()
}
$('done').onclick=()=>$('prefs').close()
function quietStatus(){
 $('status').classList.toggle('quiet',/^B(6|28) (已就緒|AI .* 次搜尋$)/.test($('status').textContent))
}
new MutationObserver(quietStatus).observe($('status'),{childList:true})
function gameButtons(){
 const watch=watching(),live=watch&&!studying()&&state.phase==='play'&&!broken
 $('watchLevels').hidden=$('autoPlay').hidden=$('stepAI').hidden=!live
 $('autoPlay').textContent=autoplay||pendingWatch?'暫停':'自動播放'
 $('autoPlay').disabled=busy&&!pendingWatch
 $('stepAI').disabled=busy||autoplay
 $('resign').hidden=watch
 if(watch){
  const [black,white]=state.settings.watch
  $('blackAI').value=String(black);$('whiteAI').value=String(white)
  $('blackAI').disabled=$('whiteAI').disabled=busy||autoplay
  if(pendingWatch&&ready)$('home').disabled=false
 }
 $('evaluate').hidden=shared()||rated()||studying()||state.phase!=='play'||aiToPlay()||broken
 $('evaluate').disabled=busy||!ready||!!variation
 $('settings').hidden=shared()
 $('matchLabel').textContent=watch?'AI 觀摩':local()?'雙人對弈':$('rated').selectedOptions[0].text+' · '+$('level').selectedOptions[0].text.split(' ')[0]

 const review=state.phase==='review',finished=state.phase==='finished',white=state.turn!==humanColor()
 const active=state.moves.length>0
 $('humanColor').disabled=busy
 $('resign').disabled=busy||broken||studying()||state.phase!=='play'
 $('colors').textContent=watch?'黑白 AI · 19 路面積計分 · 貼 7.5 目':local()?'雙人輪流 · 黑先 · 19 路面積計分 · 貼 7.5 目':'你執'+(humanColor()===1?'黑':'白')+' · AI 執'+(humanColor()===1?'白':'黑')+' · 19 路面積計分 · 貼 7.5 目'
 $('rated').disabled=$('level').disabled=busy||active
 $('limits').textContent=watch?'觀摩不計入戰績。暫停時可以調整雙方難度。':local()?'同機雙人 · 悔棋退一手，雙方停手後確認死子。':rated()?'計分局 · 不提供提示、悔棋及中途回看':'練習局 · 難度尚未校準段位，落子時間依裝置而異'
 if($('model').value==='B28')$('limits').textContent+='。B28 可能先達時間上限。'
 if(active&&rated())$('model').disabled=$('remove').disabled=true
 $('actions').hidden=studying()||broken
 $('timeline').hidden=!studying()
 $('confirmMove').hidden=finished||live
 $('confirmMove').disabled=busy||(!review&&(white||!pick))
 $('pass').hidden=finished||live
 $('pass').disabled=busy||(!review&&white)
 $('newGame').disabled=busy
 $('export').disabled=busy||broken||!state.moves.length
 $('undo').hidden=watch||review||finished||rated()
 $('undo').disabled=busy||!state.moves.length
 $('replay').hidden=rated();$('replay').disabled=busy||!state.moves.length
 $('prev').disabled=busy||cursor===0
 $('forward').disabled=busy||cursor>=state.moves.length-1
 $('seek').disabled=$('back').disabled=busy
 $('confirmMove').textContent=review?'確認結算':'確認落子'
 $('pass').textContent=review?'恢復對弈':'停一手'
 $('run').hidden=(shared()&&!studying())||(rated()&&!white&&ready)||(!studying()&&(review||finished))||broken
 $('run').disabled=busy
 $('run').textContent=!ready?'重載引擎':aiToPlay()?'AI 應手':'看老師建議'
}
function renderGame(){
 $('evaluation').hidden=true
 clearStudy()
 const view=studying()?state.moves.slice(0,cursor).reduce(match.play,match.start()):state
 list=[];board=view.board;moves=view.moves.map((m,i)=>[i%2?'W':'B',m])
 choose(null)
 const ended=view.phase==='finished',review=view.phase==='review'
 const last=view.moves.at(-1)
 $('summary').textContent=(studying()?'回看 ':'已下 ')+moves.length+' 手 · '+(ended?'已結算':review?'終局確認':view.turn===1?'輪黑':'輪白')
 $('takes').textContent='提子　黑 '+board.getCaptures(1)+' · 白 '+board.getCaptures(-1)
 $('pick').textContent=broken?'存檔無法讀取，已保留原檔。':studying()?'可先試選下一手，再請老師分析。原局會保留。':ended?'棋局已保存，可回看或匯出。':review?'點選整串死子，紅圈標記。再點一次可取消。':watching()?'可自動播放，或按下一手。':view.turn===humanColor()?'選點後按確認落子。':'等待 AI 應手'
 if(last==='pass')$('pick').textContent='上一手停手。'+$('pick').textContent
 $('result').textContent=''
 if(view.resigned){$('result').textContent=(view.resigned===1?'黑':'白')+'棋認輸 · '+(view.resigned===1?'白':'黑')+'勝'}
 else if(review||ended){
  const {black,white,neutral,lead}=match.score(state)
  $('result').textContent='黑 '+black+' · 白 '+white+'（含貼目） · 中立 '+neutral+'\n'+(review?'試算 · ':'終局 · ')+(lead>0?'黑':'白')+'勝 '+Math.abs(lead)+' 目'
 }
 if(studying()){
  $('seek').max=state.moves.length-1;$('seek').value=cursor
 }
 gameButtons()
}
function commit(next){
 clockTick()
 if(next.moves.length||next.resigned||!next.settings)next.clock=[...(state.clock||[0,0])]
 if(next.moves.length||next.settings||state.settings)next.settings=next.settings||state.settings||settings()
 try{match.save(next)}catch{$('status').textContent='無法存檔，操作未生效。請檢查儲存空間。';return false}
 if(!next.moves.length){report=null;try{localStorage.removeItem(review.cacheKey)}catch{}}
 state=next;cursor=null;renderGame();lock(false);return true
}
function selectMove(m){
 if(broken)return
 if(!studying()&&state.phase==='review'){
  try{commit(match.toggle(state,m))}catch{$('status').textContent='請點選棋子。'}
  return
 }
 if(!studying()&&(watching()||state.phase!=='play'||state.turn!==humanColor()))return
 try{
  board.makeMove(moves.length%2?-1:1,match.point(m),rules)
  choose(m)
  if(list.length){list=[];$('result').textContent='';clearStudy();draw()}
 }catch{choose(null);$('pick').textContent='此點已有棋子、自殺或違反劫規則，請再選。'}
 gameButtons()
}
function human(m){
 if(!commit(match.play(state,m)))return
 if(m!=='pass')stoneSound()
 if(state.phase==='review')$('status').textContent='雙方停手'
 else if(local())$('status').textContent=state.turn===1?'請交給黑方':'請交給白方'
 else $('run').click()
}
function reply(){
 pendingWatch=false
 lock(false)
 for(const a of academy.replies(latest.list,match.opponentLevel(state)??settings().level)){
  const m=a.move.toLowerCase()==='pass'?'pass':a.move
  let next
  try{next=match.play(state,m)}catch{continue}
  if(commit(next)){
   if(m!=='pass')stoneSound()
   const line=(watching()?(state.turn===-1?'黑 AI ':'白 AI '):'AI ')+(m==='pass'?'停一手':m)
   $('status').textContent=line
   log.unshift('對弈第 '+state.moves.length+' 手 · '+line);log=log.slice(0,10);stats()
   if(watching()&&autoplay){
    if(state.phase==='play')watchTimer=setTimeout(requestWatch,900)
    else pauseWatch()
   }
  }else if(watching())pauseWatch()
  return
 }
 fail('無合法應手，請重試')
}
$('confirmMove').onclick=()=>{
 if(state.phase==='review'){
  if(confirm($('result').textContent+'，確定結算？')&&commit(match.settle(state))){
   if(!shared()){
    book.games.push({...state.settings,lead:match.score(state).lead,time:Date.now()})
    book.games=book.games.slice(-200);updateBook()
   }
   $('status').textContent='結算完成'
   if(!shared()&&!document.hidden)scanGame()
  }
 }else if(pick)human(pick)
}
$('pass').onclick=()=>{
 if(state.phase==='review'){
  if(commit(match.resume(state))){
   $('status').textContent='已撤回兩次停手'
   if(aiToPlay())$('run').click()
  }
 }else if(confirm('確定停一手？'))human('pass')
}
$('undo').onclick=()=>{
 if(confirm(local()?'雙方同意撤回上一手？':'回到你上次落子前？')&&commit(match.rewind(state)))$('status').textContent='已悔棋'
}
$('resign').onclick=()=>{
 if(busy||state.phase!=='play'||!confirm((local()?(state.turn===1?'黑方':'白方'):'')+'確定認輸並結束棋局？'))return
 if(commit(match.resign(state,humanColor()))){if(!shared()){book.games.push({...state.settings||settings(),lead:-humanColor(),resigned:true,time:Date.now()});book.games=book.games.slice(-200);updateBook()}$('prefs').close();$('status').textContent='已認輸，可回看棋局'}
}
$('newGame').onclick=()=>{
 if(!confirm('新局會取代目前棋局。確定開始？'))return
 const next=watching()?match.watchGame(...state.settings.watch,$('model').value):local()?match.localGame():match.start()
 if(!shared())next.settings={...settings(),human:Number($('humanColor').value)|| (Math.random()<.5?1:-1)}
 if(commit(next)){broken=false;renderGame();$('status').textContent='新局已就緒';if(aiToPlay())$('run').click()}
}
$('export').onclick=()=>{
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([match.sgf(state)],{type:'application/x-go-sgf'}))
 a.download='GoAcademy-'+Date.now()+'.sgf';document.body.append(a);a.click();a.remove()
 setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
function seek(n){
 if(watching())pauseWatch()
 cursor=n;renderGame()
 $('status').textContent=studying()?'回看不改寫對局':'已返回原局'
 if(aiToPlay())$('run').click()
}
$('replay').onclick=()=>seek(Math.max(0,state.moves.length-2))
$('seek').oninput=e=>seek(Number(e.target.value))
$('prev').onclick=()=>seek(cursor-1)
$('forward').onclick=()=>seek(cursor+1)
$('back').onclick=()=>seek(null)
$('mode').onclick=()=>{
 game=!game;setTable(game);cursor=null;lesson=null;clearStudy()
 if(!$('turn').value||$('turn').value==='custom')$('turn').value='76'
 $('mode').textContent=game?'選點練習':'人機對弈'
 $('game').hidden=$('more').hidden=!game
 for(const el of [$('turn').parentElement,document.querySelector('aside>small'),$('retry'),$('stats'),$('review')])el.hidden=game
 $('run').hidden=false
 if(game){
  try{
   state=match.restore();broken=false
   if(state.moves.length&&!state.settings)state.settings={level:3,rated:false,model:$('model').value}
   if(state.settings&&!shared()){
    $('humanColor').value=String(state.settings.human??1)
    $('rated').value=state.settings.rated?'1':'0';$('level').value=String(state.settings.level)
    if(rated()&&state.settings.model!==$('model').value){
     if(state.settings.model==='B28'&&$('model').options[1].disabled){
      game=false;setTable(false);$('mode').textContent='人機對弈';$('game').hidden=$('more').hidden=true
      for(const el of [$('turn').parentElement,$('origin'),$('retry'),$('stats'),$('review')])el.hidden=false
      reset();lock(false);$('status').textContent='計分局使用 B28，請先安裝後再續局。';return
     }
     $('model').value=state.settings.model
     return init()
    }
   }
  }catch{broken=true;state=match.start()}
 }
 reset();lock(false)
 $('status').textContent=$('model').value+(ready?' 已就緒':' 待載入')
 if(aiToPlay()&&ready)$('run').click()
}

import * as academy from './academy.mjs'
let book=academy.empty(),lesson=null,variation=null,stored=true
try{const raw=localStorage.getItem(academy.key);if(raw)book=academy.validate({version:1,book:JSON.parse(raw),practice:{records:{},log:[]}},[]).book}catch{stored=false}
function showBook(){
 const due=book.lessons.filter(x=>x.due<=Date.now()).length
 $('due').textContent='收藏 '+book.lessons.length+' / 100 題 · 今日待練 '+due+' 題'
 $('progress').textContent=academy.overview(book)
 $('shelf').hidden=!book.lessons.length
 $('items').replaceChildren(...book.lessons.map(x=>new Option(x.tag+' · 第 '+(x.moves.length+1)+' 手 · '+(x.due<=Date.now()?'待練':new Date(x.due).toLocaleDateString('zh-TW')),x.id)))
 if(!stored)$('feedback').textContent='無法讀取學習紀錄，原資料保留。'
}
function updateBook(message){
 try{
  if(!stored)throw Error()
  localStorage.setItem(academy.key,JSON.stringify(book))
  if(message)$('feedback').textContent=message
 }catch{$('feedback').textContent='研習簿無法儲存，請檢查空間並備份。'}
 showBook()
}
function personal(item){
 if(game)$('mode').click()
 lesson=item
 reset();lock(false)
 $('status').textContent='先試選，再分析。'
 canvas.scrollIntoView({block:'start'})
}
const current=()=>book.lessons.find(x=>x.id===$('items').value)
$('openItem').onclick=()=>personal(current())
$('forget').onclick=()=>{
 const item=current()
 if(!confirm('移除此題？已累積的練習次數仍會保留。'))return
 book.lessons=book.lessons.filter(x=>x!==item)
 if(lesson===item)change('76')
 updateBook('已移除')
}
$('daily').onclick=()=>{
 const item=[...book.lessons].sort((a,b)=>a.due-b.due)[0]
 if(item&&item.due<=Date.now())return personal(item)
 if(game)$('mode').click()
 change(pending()[0]||positions.find(p=>!records[p.id])?.id||positions[Math.floor(Date.now()/86400000)%positions.length].id)
 $('status').textContent='今天沒有到期收藏題，先練這一題。'
 canvas.scrollIntoView({block:'start'})
}
$('keep').onclick=()=>{
 const first=list[0].move,actual=studying()?state.moves[cursor]:pick||lesson?.actual||first
 const item=academy.addLesson(book,moves.map(m=>m[1]),actual,first,$('model').value,academy.classify(board,moves.length%2?-1:1,actual))
 if(lesson)lesson=item
 updateBook('已收藏。重練與首選一致後，會間隔 1、3、7、14、30 天再複習。')
 $('items').value=item.id
 $('status').textContent='已收藏 · '+item.tag
}
function clearStudy(){
 variation=null;$('lessonTools').hidden=true;$('line').textContent='試走老師首選';$('keep').hidden=false
}
$('line').onclick=()=>{
 if(variation){
  ;({moves,board,pick,list}=variation)
  $('result').textContent=variation.result;$('pick').textContent=variation.note
  variation=null;$('line').textContent='試走老師首選';$('keep').hidden=false
  $('status').textContent='已回到原局';draw();lock(false);return
 }
 const m=list[0].move
 if(m==='PASS')return
 const sign=moves.length%2?-1:1
 const after=board.makeMove(sign,match.point(m),rules)
 variation={moves,board,pick,list,result:$('result').textContent,note:$('pick').textContent}
 board=after;moves=[...moves,[sign===1?'B':'W',m]]
 list=[];choose(null);$('pick').textContent='試走 '+m+' · 以下是對手的可能回應'
 $('result').textContent='';$('keep').hidden=true;$('line').textContent='回到原局'
 lock(false);$('run').onclick()
}
function settings(){
 return {human:state.settings?.human??1,rated:$('rated').value==='1',level:Number($('level').value),model:$('model').value}
}
function rated(){return game&&state.phase!=='finished'&&(state.settings||settings()).rated}
$('rated').onchange=$('level').onchange=()=>{
 if(!state.moves.length){state.settings=settings();renderGame();lock(false)}
}
function download(data,name){
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}))
 a.download=name;document.body.append(a);a.click();a.remove()
 setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
$('backup').onclick=()=>{
 try{
  const data={version:1,book,practice:{records,log},match:JSON.parse(localStorage.getItem(match.slot))}
  academy.validate(data,positions.map(p=>p.id))
  download(data,'GoAcademy-'+Date.now()+'.json')
 }catch{$('feedback').textContent='無法建立有效備份，請檢查本機資料。'}
}
$('restore').onclick=()=>$('file').click()
$('file').onchange=async e=>{
 const f=e.target.files[0];e.target.value=''
 if(!f)return
 try{
  if(f.size>5000000)throw Error()
  const data=academy.validate(JSON.parse(await f.text()),positions.map(p=>p.id))
  if(busy||!confirm('還原 '+data.book.lessons.length+' 題、'+data.book.games.length+' 局結算紀錄，並取代本機進度？'))return
  const entries=[[key,data.practice],[academy.key,data.book],[match.slot,data.match]]
  const original=entries.map(([k])=>[k,localStorage.getItem(k)])
  try{
   for(const [k,v] of entries)v===null?localStorage.removeItem(k):localStorage.setItem(k,JSON.stringify(v))
  }catch(err){
   for(const [k] of entries)localStorage.removeItem(k)
   for(const [k,v] of original)if(v!==null)localStorage.setItem(k,v)
   throw err
  }
  location.reload()
 }catch{$('feedback').textContent='還原失敗，請檢查格式與儲存空間。'}
}
showBook()

import * as review from './review.mjs'
let scanning=null,report=null,shown='',persisted=true,autoDeep=true
function reportMove(r){
 const row=document.createElement('article')
 const title=document.createElement('strong')
 title.textContent='第 '+(r.i+1)+' 手 · '+r.tag+' · 實戰 '+r.actual
 row.append(title)
 for(const [model,x] of [['B6',r],['B28',r.deep]]){
  if(!x)continue
  const line=document.createElement('div')
  const delta=x.actual===x.best?'與實戰相同':x.gap===null?'資料不足':(x.gap>0?'+':'')+x.gap.toFixed(1)+' 目'
  line.textContent=model+' 首選 '+review.label(x.best)+' · '+delta
  const n=document.createElement('small')
  n.textContent='選點搜尋 '+x.n+' 次'+(x.pair?' · 兩邊各 '+x.pair+' 次':'')
  row.append(line,n)
 }
 const tip=document.createElement('p')
 tip.textContent=academy.prompts[r.tag]||''
 if(r.deep){
  const note=document.createElement('strong')
  note.textContent=r.deep.gap===null?'複查資料不足':r.deep.gap<=0?'複查未確認差距，請自行重試':r.deep.best===r.best?'兩模型首選相同':'兩模型首選不同，建議比較兩種走法'
  row.append(note)
 }
 row.append(tip)
 const buttons=document.createElement('div')
 buttons.className='row'
 const retry=document.createElement('button'),keep=document.createElement('button')
 retry.textContent='回到原局重練';keep.textContent='加入研習簿'
 retry.disabled=keep.disabled=busy||!!variation
 retry.onclick=()=>{
  seek(r.i)
  $('status').textContent='第 '+(r.i+1)+' 手 · 試選後按看老師建議，不會改寫原局。'
  canvas.scrollIntoView({block:'start'})
 }
 keep.onclick=()=>{
  const item=academy.addLesson(book,state.moves.slice(0,r.i),r.actual,(r.deep||r).best,r.deep?'B28':'B6',r.tag)
  updateBook('已收藏第 '+(r.i+1)+' 手')
  $('items').value=item.id;keep.textContent=stored?'已加入':'暫存於本頁'
 }
 buttons.append(retry,keep);row.append(buttons)
 return row
}
function showReport(note){
 const visible=game&&!shared()&&!broken&&!rated()&&!variation&&!studying()&&!aiToPlay()&&review.indices(state.moves,humanColor()).length>0
 $('jump').hidden=$('report').hidden=!visible
 if(!visible){$('report').classList.remove('expanded');shown='';return}
 const key=(humanColor()===1?'':'W:')+state.moves.join(',')
 if(report?.key!==key){
  report=review.previous(state.moves,humanColor());shown='';persisted=true
  $('scanState').textContent=''
  $('each').replaceChildren()
  $('allRows').open=false
 }
 const rows=report.rows,count=review.indices(state.moves,humanColor()).length,done=rows.length===count
 const installed=!$('model').options[1].disabled
 const targets=done?review.targets(rows):[],checked=targets.filter(x=>x.deep).length
 $('deep').disabled=busy||!installed
 $('deep').checked=installed&&autoDeep
 $('deepText').textContent=installed?'B28 複查差距最大的 3 手':'未安裝 B28 · 僅使用 B6'
 $('scan').hidden=!!scanning;$('pauseScan').hidden=!scanning
 $('scan').disabled=busy||(done&&(!installed||!autoDeep||checked===targets.length))
 $('scan').textContent=done?$('scan').disabled?'覆盤完成':'用 B28 複查':rows.length?'繼續覆盤':'開始覆盤'
 $('meter').max=count+(installed&&autoDeep?targets.length:0)
 $('meter').value=rows.length+(installed&&autoDeep?checked:0)
 $('coverage').textContent='玩家 '+rows.length+' / '+count+' 手'+(checked?' · B28 已查 '+checked+' 手':'')
 if(note)$('scanState').textContent=note+(persisted?'':' · 進度無法儲存')
 const stamp=[rows.length,checked,busy].join('/')
 if(stamp===shown)return
 shown=stamp
 const same=rows.filter(x=>x.actual===x.best).length
 const gaps=review.ranked(rows)
 $('explain').textContent=rows.length?'B6 首選相同 '+same+' 手 · 估差至少 3 目 '+gaps.filter(x=>x.gap>=3).length+' 手 · 資料不足 '+rows.filter(x=>x.gap===null).length+' 手。'+(gaps.length?'以下依 B6 初篩差距排序。':'可展開逐手明細。'):'掃描你的落子，略過停手。可隨時暫停，稍後續跑。新局會取代報告，請先收藏。'
 $('highlights').replaceChildren(...gaps.slice(0,3).map(reportMove))
 $('allRows').hidden=!rows.length||!!scanning
 if($('allRows').open&&!scanning)listRows()
}
function listRows(){
 $('each').replaceChildren(...report.rows.map(reportMove))
}
$('allRows').ontoggle=()=>{if($('allRows').open&&!scanning&&report)listRows()}
$('deep').onchange=()=>{autoDeep=$('deep').checked;showReport()}
$('pauseScan').onclick=()=>scanning?.abort()
async function scanGame(){
 if(busy||scanning||$('report').hidden||$('scan').disabled)return
 const deep=$('deep').checked
 stop();clearStudy();renderGame()
 scanning=new AbortController()
 lock(true)
 $('report').classList.add('expanded');$('closeReport').disabled=true
 $('report').scrollIntoView({block:'nearest'})
 $('status').textContent='整盤覆盤中，可按暫停返回對弈。'
 let message='覆盤完成'
 try{
  await review.scan(state.moves,report,deep,scanning.signal,note=>{
   persisted=review.save(report);showReport(note)
  },humanColor())
 }catch(e){message=scanning.signal.aborted?'已暫停，保留已完成的分析':'已停止 · '+e.message}
 finally{
  scanning=null;$('closeReport').disabled=false
  if(document.hidden){lock(false);$('status').textContent='請重載引擎'}
  else await init()
  showReport(message)
 }
}
$('scan').onclick=scanGame

let lobbyColor=1
try{const v=localStorage.getItem('go-academy.color.v1');if(v!==null&&[1,-1,0].includes(Number(v)))lobbyColor=Number(v)}catch{}
function colorLabel(){return lobbyColor===1?'玩家先行':lobbyColor===-1?'AI 先行':'隨機決定先後手'}
function selectLobbyColor(v){
 lobbyColor=v
 try{localStorage.setItem('go-academy.color.v1',String(v))}catch{}
 for(const el of $('lobbyColors').querySelectorAll('button'))el.setAttribute('aria-pressed',String(Number(el.dataset.color)===v))
 $('humanColor').value=String(v)
 refreshLobby()
}
for(const el of $('lobbyColors').querySelectorAll('button'))el.onclick=()=>selectLobbyColor(Number(el.dataset.color))
$('humanColor').onchange=()=>selectLobbyColor(Number($('humanColor').value))
function refreshLobby(){
 let saved
 try{saved=match.restore()}catch{$('saved').textContent='存局讀取異常，請先備份'}
 if(saved){
  const n=saved.moves.length,existing=n>0||saved.phase!=='play'
  $('lobbyNew').hidden=!existing
  $('watchNow').querySelector('strong').textContent=existing?'觀摩新局':'AI 觀摩'
  $('localPlay').querySelector('strong').textContent=existing?'雙人新局':'雙人對弈'
  for(const el of $('lobbyColors').querySelectorAll('button'))el.setAttribute('aria-pressed',String(Number(el.dataset.color)===lobbyColor))
  $('playNow').querySelector('strong').textContent=!existing?'人機對弈':saved.phase==='finished'?'查看終局':saved.phase==='review'?'確認死子':match.isWatch(saved)?'繼續觀摩':'繼續對弈'
  $('saved').textContent=existing?(match.isWatch(saved)?'AI 觀摩':match.isLocal(saved)?'雙人對弈':saved.settings?.rated?'計分局':'練習局')+' · 已下 '+n+' 手':'19 路 · '+colorLabel()
 }
 $('count').textContent='已練 '+positions.filter(p=>records[p.id]).length+' / '+positions.length+' 題'
 $('today').textContent='今日待練 '+book.lessons.filter(x=>x.due<=Date.now()).length+' 題'
 $('welcome').textContent=ready?'先選點，再按確認落子。進度保存在本機。':'AI 尚未就緒，進入後可重新載入。'
}
function enterLobbyChoice(play){
 document.body.classList.remove('landing')
 if(game!==play)$('mode').click()
 window.scrollTo(0,0)
}
function startLobbyGame(replace=false,two=false,watch=false){
 if(busy)return
 try{
  const saved=match.restore()
  if(replace&&(saved.moves.length||saved.phase!=='play')&&!confirm('開始新局會取代目前棋局，確定？'))return
  if(replace||(!saved.moves.length&&saved.phase==='play')){
   const next=watch?match.watchGame(0,0,$('model').value):two?match.localGame():match.start()
   if(!two&&!watch)next.settings={...settings(),human:lobbyColor|| (Math.random()<.5?1:-1)}
   match.save(next);state=next;broken=false
   if(game){cursor=null;renderGame();lock(false);$('status').textContent='新局已就緒'}
  }
 }catch{if(replace){$('welcome').textContent='無法建立新局，請先備份並檢查儲存空間。';return}}
 enterLobbyChoice(true)
 if(aiToPlay()&&ready&&!busy)$('run').click()
}
$('watchNow').onclick=()=>startLobbyGame(true,false,true)
$('localPlay').onclick=()=>startLobbyGame(true,true)
$('playNow').onclick=()=>startLobbyGame()
$('lobbyNew').onclick=()=>startLobbyGame(true)
$('practiceNow').onclick=()=>enterLobbyChoice(false)
$('journal').onclick=()=>{
 document.body.classList.remove('landing')
 showBook()
 if(game)$('mode').click()
 $('school').scrollIntoView()
}
$('home').onclick=()=>{
 if(watching())pauseWatch()
 $('report').classList.remove('expanded')
 refreshLobby()
 document.body.classList.add('landing')
 window.scrollTo(0,0)
}
$('jump').onclick=()=>{$('report').classList.add('expanded');$('report').scrollIntoView()}
$('closeReport').onclick=()=>{$('report').classList.remove('expanded');window.scrollTo(0,0)}

lock(true)
const positions=(await (await fetch('./positions')).text()).trim().split('\n').map(s=>JSON.parse(s))
for(const p of positions)$('turn').add(new Option('第 '+p.id+' 手後',p.id))
$('turn').value='76';stats();await storage();await init()
