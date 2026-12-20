export const version='s12043015936-u8'
const hashes={B6:'84da521393242ade28b8304b21fe68c756d71b0a5c8eb17f95539046d31a9dee',B28:'2b9247ea55433a8e4308ba6ed4f49159736b1314978c89b24668f2b4a91ed23c'}
async function check(data,key){
 const digest=await crypto.subtle.digest('SHA-256',data)
 if(Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('')!==hashes[key])throw Error(key+' 校驗失敗')
 return data
}
function db(op){
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open('go-academy-models',1)
  req.onupgradeneeded=()=>req.result.createObjectStore('models')
  req.onerror=()=>reject(req.error)
  req.onsuccess=()=>{
   const conn=req.result,t=conn.transaction('models',op?'readwrite':'readonly'),s=t.objectStore('models')
   const result=op?op(s):s.get('B28')
   t.oncomplete=()=>resolve(result.result)
   t.onabort=()=>reject(t.error)
   conn.close()
  }
 })
}
export const remove=()=>db(s=>s.delete('B28'))
export async function installed(){
 const r=await db()
 if(!r)return ''
 if(r.version===version)await check(r.data,'B28')
 return r.version
}
export async function load(key){
 if(key==='B6')return check(await (await fetch('./b6.onnx')).arrayBuffer(),key)
 const r=await db()
 if(r?.version!==version)throw Error('請重新安裝 B28')
 return check(r.data,key)
}
export async function install(report,signal){
 let received=0,part=0,current
 const compressed=new ReadableStream({
  async pull(c){
   while(true){
    if(!current){
     if(part===4){c.close();return}
     const r=await fetch('./b28.part0'+part++,{cache:'no-store',signal})
     if(!r.ok)throw Error('下載失敗 '+r.status)
     current=r.body.getReader()
    }
    const {done,value}=await current.read()
    if(!done){c.enqueue(value);return}
    current.releaseLock();current=null
   }
  },
  cancel(){return current?.cancel()}
 })
 const stream=compressed.pipeThrough(new TransformStream({transform(chunk,c){
  received+=chunk.length
  report((received/1e6).toFixed(1)+' MB')
  c.enqueue(chunk)
 }})).pipeThrough(new DecompressionStream('gzip'))
 const reader=stream.getReader(),data=new ArrayBuffer(75176896),view=new Uint8Array(data)
 let offset=0
 while(true){
  const {done,value}=await reader.read()
  if(done)break
  if(offset+value.length>view.length){await reader.cancel();throw Error('檔案過大')}
  view.set(value,offset);offset+=value.length
 }
 if(offset!==view.length)throw Error('檔案不完整')
 report('核對 SHA-256')
 await check(data,'B28')
 signal.throwIfAborted()
 await db(s=>s.put({version,data},'B28'))
}
