// Actual NEXSYNC signaling and app code with a deterministic substitute for browser-only APIs.
// The separate Check.command exercises the browser APIs on a Mac.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {start} from '../server.mjs'
import {Connection} from '../public/connection.mjs'
const nativeFetch=globalThis.fetch,delay=globalThis.setTimeout
const wait=ms=>new Promise(r=>delay(r,ms))
const pairs=new Map()
class Peer{
  createDataChannel(){
    const a={},b={}
    for(const [x,y] of [[a,b],[b,a]]){
      x.send=data=>{queueMicrotask(()=>y.onmessage({data}))}
      x.bufferedAmount=0
    }
    this.offer='v=0\r\na='+Math.random()
    this.out=a;this.in=b;pairs.set(this.offer,this)
    return this.out
  }
  async setLocalDescription(){
    this.localDescription={sdp:this.offer||this.other.offer+' answer'}
    this.iceGatheringState='complete';this.onicegatheringstatechange()
  }
  async setRemoteDescription({type,sdp}){
    if(type==='offer'){
      this.other=pairs.get(sdp)
      this.other.receiver=this
    }else{
      assert.equal(sdp,this.offer+' answer')
      delay(()=>{
        this.receiver.ondatachannel({channel:this.in})
        this.out.readyState=this.in.readyState='open'
        this.out.onopen();this.in.onopen()
      },5)
    }
  }
  close(){
    if(this.out?.readyState==='open'){
      this.out.readyState=this.in.readyState='closed'
      this.out.onclose();this.in.onclose()
    }
  }
}
async function until(fn,desc){
  for(let i=0;i<250;i++){if(fn())return;await wait(10)}
  throw Error('Timed out: '+desc)
}
test('two clients complete approval, rotate key, exchange, reconnect and forget',async t=>{
  const port=56000+Math.floor(Math.random()*3000)
  const url='http://127.0.0.1:'+port
  const stop=await start({port,localOnly:true,check:true})
  t.after(stop)
  const storage=new Map()
  for(const [k,v] of Object.entries({
    localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
    window:{RTCPeerConnection:Peer},RTCPeerConnection:Peer,location:{pathname:'/',hash:''},history:{replaceState(){}},
    fetch:(path,options)=>nativeFetch(url+path,{...options,headers:{...options.headers,origin:url}}),
    setTimeout:(fn,ms)=>delay(fn,ms>10000?ms:Math.max(15,ms/30)).unref()
  }))Object.defineProperty(globalThis,k,{value:v,configurable:true,writable:true})
  const m=[],p=[],codes={},cfg={host:true,ip:'127.0.0.1',check:true}
  const ui=(role,log)=>({status:s=>{if(s.code)codes[role]=s.code},up(){},down(){},receive:msg=>log.push(msg)})
  const mac=new Connection(cfg,ui('mac',m))
  await until(()=>mac.qr,'QR')
  const original=mac.key
  location.pathname='/phone';location.hash='#'+original
  const phone=new Connection(cfg,ui('phone',p))
  await until(()=>mac.state==='approve','waiting for explicit approval')
  assert.equal(phone.state,'confirm')
  assert.equal(codes.phone,codes.mac)
  assert.equal(mac.send('secret'),false)
  mac.approve()
  const connected=()=>mac.state==='online'&&phone.state==='online'
  await until(connected,'pairing')
  assert.equal(mac.key,phone.key);assert.notEqual(original,mac.key)
  assert.equal(storage.size,2)
  mac.send({op:'request'});phone.send({op:'text',text:'hello'})
  await until(()=>p.length&&m.length,'data exchange')
  assert.equal(p[0].op,'request');assert.equal(m[0].text,'hello')
  const known=phone.key
  phone.reset()
  await until(connected,'reconnect')
  assert.equal(phone.key,known)
  mac.forget()
  await until(()=>!mac.known&&!phone.known,'forget')
  assert.equal(storage.size,0);assert.notEqual(mac.key,known)
  mac.epoch++;phone.epoch++
})
test('browser check is restricted to its own loopback mode',async t=>{
  await assert.rejects(start({check:true}),/loopback/)
  const port=59000+Math.floor(Math.random()*3000)
  const stop=await start({port,localOnly:true,check:true});t.after(stop)
  for(const name of ['check.html','check.mjs']){
    const r=await nativeFetch('http://127.0.0.1:'+port+'/'+name)
    assert.equal(await r.text(),readFileSync(new URL(name,import.meta.url),'utf8'))
  }
})
