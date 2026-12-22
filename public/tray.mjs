import {random} from './connection.mjs'
export const limit=100*1024*1024, capacity=500*1024*1024
export const isURL=s=>{try{return /^https?:\/\//i.test(s)&&!/[\s]/.test(s)&&!!new URL(s).hostname}catch{return false}}
export const safeName=s=>String(s||'File').replace(/[\x00-\x1f/\\:\u202a-\u202e\u2066-\u2069]/g,'_').slice(0,180).replace(/^\.+$/,'file')
const idOk=id=>typeof id==='string'&&/^[a-f0-9]{40}$/.test(id)
export function item({name,text,blob,capture},source,prev){
  if(text!=null){
    if(typeof text!=='string'||text.length>4000||!text.trim())throw Error('Enter 1–4,000 characters.')
    const kind=isURL(text.trim())?'link':'note'
    return {id:random(),kind,text:kind==='link'?text.trim():text,name:text.trim().split('\n')[0].slice(0,90),at:Date.now(),source,size:0}
  }
  // Browser file pickers and drag sources can create Blobs in another window.
  try { Blob.prototype.slice.call(blob,0,0) }
  catch { throw Error('Select a file to share.') }
  if(blob.size>limit)throw Error('Files can be up to 100 MB.')
  if(capture && blob.type!=='image/jpeg')throw Error('Capture must be a JPEG.')
  const id=prev?.id||random()
  return {id,kind:capture?'capture':'file',at:Date.now(),name:prev?.name||(capture?'capture-'+id.slice(0,8)+'.jpg':safeName(name)),
    source,size:blob.size,blob,pin:!!prev?.pin,version:(prev?.version||0)+1}
}
export function checkSpace(items,next){
  const rest=items.filter(a=>a.id!==next.id)
  if(rest.length>=100||rest.reduce((sum,a)=>sum+a.size,0)+next.size>capacity)throw Error('Tray full. Remove items on the computer first.')
}
export async function openDB(check=false){
  const db=await new Promise((resolve,reject)=>{
    const r=indexedDB.open(check?'nexsync-self-test':'nexa-local',1)
    r.onupgradeneeded=()=>r.result.createObjectStore('tray',{keyPath:'id'})
    r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)
  })
  return (method,arg)=>new Promise((resolve,reject)=>{
    const tx=db.transaction('tray',method==='getAll'?'readonly':'readwrite')
    const r=tx.objectStore('tray')[method](arg)
    tx.oncomplete=()=>resolve(r.result);tx.onabort=()=>reject(tx.error)
  })
}
// Each direction has a single serialized binary stream. Control messages can interleave.
export class Stream{
  constructor(link,progress){this.link=link;this.progress=progress;this.queue=Promise.resolve()}
  send(meta,blob){
    const ch=this.link.dc
    const work=async()=>{
      if(!ch||ch.readyState!=='open')throw Error('Reconnect before sending.')
      const check=()=>{if(ch!==this.link.dc||ch.readyState!=='open')throw Error('Connection lost. Send again.')}
      check()
      ch.send(JSON.stringify({op:'begin',...meta,size:blob.size,type:blob.type}))
      for(let pos=0;pos<blob.size;){
        const data=new Uint8Array(await blob.slice(pos,pos+262144).arrayBuffer())
        for(let i=0;i<data.length;i+=16384){
          check()
          while(ch.bufferedAmount>524288){await new Promise(r=>setTimeout(r,16));check()}
          ch.send(data.subarray(i,i+16384))
        }
        pos+=data.length;this.progress(pos,blob.size,'Sending')
      }
      check();ch.send(JSON.stringify({op:'end'}))
    }
    const next=this.queue.then(work)
    this.queue=next.catch(()=>{})
    return next
  }
  receive(m){
    if(m.op==='begin'){
      if(this.rx||!Number.isSafeInteger(m.size)||m.size<0||m.size>limit||!idOk(m.token)||typeof m.type!=='string'||m.type.length>128)throw Error('Invalid header')
      this.rx={meta:m,chunks:[],size:0}
    }else if(m instanceof ArrayBuffer){
      const r=this.rx
      if(!r||!m.byteLength||m.byteLength>16384||(r.size+=m.byteLength)>r.meta.size||r.chunks.length>=6500)throw Error('Invalid chunk')
      r.chunks.push(m);this.progress(r.size,r.meta.size,'Receiving')
    }else if(m.op==='end'){
      const r=this.rx;this.rx=null
      if(!r||r.size!==r.meta.size)throw Error('Truncated transfer')
      return {meta:r.meta,blob:new Blob(r.chunks,{type:r.meta.type})}
    }
  }
}
