import test from 'node:test'
import assert from 'node:assert/strict'
import {createHmac,randomBytes} from 'node:crypto'
import {request} from 'node:http'
import {readFileSync} from 'node:fs'
import {privateIP,qr,start} from '../server.mjs'
import {item,checkSpace,limit,capacity,Stream,safeName,isURL} from '../public/tray.mjs'
import {sign} from '../public/hmac.mjs'
import {random} from '../public/connection.mjs'

test('only private IPv4 interfaces qualify',()=>{
  for(const ip of ['192.168.0.9','10.0.0.9','172.16.1.5','172.31.0.1'])assert.ok(privateIP(ip))
  for(const ip of ['169.254.1.1','172.32.0.2','127.0.0.1','8.8.8.8','::1'])assert.ok(!privateIP(ip))
})
test('browser HMAC matches Node for real-sized SDP',()=>{
  for(const len of [0,55,56,63,64,65,700,2500,16000]){
    const key=random(),s=randomBytes(len).toString('base64')
    assert.equal(sign(key,s),createHmac('sha256',key).update(s).digest('hex'))
  }
})
test('QR generator handles longest local URL and rotates',()=>{
  const prefix='http://192.168.255.255:65535/phone#'
  const a=qr(prefix+random())
  assert(a.size>30&&a.size<80);assert(a.path.length>1000);assert.notEqual(a.path,qr(prefix+random()).path)
})
test('filenames and URL schemes are constrained',()=>{
  assert.equal(safeName('../a:b\\x'),'.._a_b_x')
  assert.equal(safeName('..'),'file')
  assert.equal(safeName('x'.repeat(1000)).length,180)
  for(const s of ['javascript:alert(1)','data:image/png,','ftp://localhost','file:///etc','https://bad url'])assert(!isURL(s))
  assert(isURL('https://example.org/a?j=1#b'))
})
test('links, Unicode and invalid notes',()=>{
  assert.equal(item({text:' नमस्ते 👋 '},'Mac').kind,'note')
  assert.equal(item({text:'https://example.org'},'Mac').kind,'link')
  for(const text of [' ','x'.repeat(4001),5])assert.throws(()=>item({text},'Mac'))
})
test('retakes preserve id, name and pin, increment version',()=>{
  const first=item({blob:new Blob(['a'],{type:'image/jpeg'}),capture:true},'Android')
  first.pin=true
  const next=item({blob:new Blob(['b2'],{type:'image/jpeg'}),capture:true},'Android',first)
  assert.equal(next.id,first.id);assert.equal(next.version,2);assert.equal(next.name,first.name);assert(next.pin);assert.equal(next.size,2)
  assert.throws(()=>item({blob:new Blob(['a']),capture:true},'Android'))
})
test('capacity includes replacement delta, count and size',()=>{
  assert.throws(()=>checkSpace([{id:'a',size:capacity}],{id:'b',size:1}))
  checkSpace([{id:'a',size:capacity}],{id:'a',size:1000})
  assert.throws(()=>checkSpace(Array.from({length:100},()=>({id:'a',size:0})),{id:'b',size:0}))
})
test('ordered chunks round-trip independently, including empty and 5 MB+ files',async()=>{
  const outs=[]
  const rx=new Stream(null,()=>{})
  const dc={readyState:'open',bufferedAmount:0,send(data){
    const packet=typeof data==='string'?JSON.parse(data):data.slice().buffer
    const got=rx.receive(packet);if(got)outs.push(got)
  }}
  const tx=new Stream({dc},()=>{})
  const buffers=[0,1,16383,16384,16385,5*1024*1024+7].map(n=>randomBytes(n))
  await Promise.all(buffers.map((b,k)=>tx.send({token:random(),name:String(k)},new Blob([b]))))
  assert.equal(outs.length,buffers.length)
  for(const [k,o] of outs.entries()){
    assert.equal(o.meta.name,String(k));assert(Buffer.from(await o.blob.arrayBuffer()).equals(buffers[k]))
  }
})
test('stream rejects crossing bounds, missing header, interleaving and truncation',()=>{
  const s=new Stream(null,()=>{}),head={op:'begin',token:random(),type:'',size:10}
  assert.throws(()=>s.receive(new ArrayBuffer(5)))
  for(const size of [limit+1,-1,NaN,1.1])assert.throws(()=>s.receive({...head,size}))
  s.receive(head);assert.throws(()=>s.receive(head));assert.throws(()=>s.receive({op:'end'}))
  s.receive(head);assert.throws(()=>s.receive(new ArrayBuffer(12)))
})
test('connection loss aborts a queued transfer',async()=>{
  const s=new Stream({dc:{readyState:'closed'}},()=>{})
  await assert.rejects(s.send({token:random()},new Blob()))
})
test('UI assets, IDs and referenced icons are complete',()=>{
  const get=n=>readFileSync(new URL('../public/'+n,import.meta.url),'utf8')
  const html=get('index.html'),js=get('app.mjs'),svg=get('icons.svg')
  const ids=[...html.matchAll(/\bid="(.*?)"/g)].map(m=>m[1])
  assert.equal(ids.length,new Set(ids).size)
  for(const [,id] of js.matchAll(/\$\('([a-zA-Z]+)'\)/g))assert(ids.includes(id)||js.includes('id="'+id+'"'),id)
  for(const [,k] of [...html.matchAll(/data-icon="(.*?)"/g),...js.matchAll(/icon\('([A-Za-z0-9]+)'\)/g)])assert(svg.includes('id="'+k+'"'),k)
})
test('loopback HTTP signaling',async t=>{
  const port=45000+Math.floor(Math.random()*9000)
  const stop=await start({port,localOnly:true});t.after(stop)
  const url='http://127.0.0.1:'+port
  const post=(path,data={},origin=url)=>fetch(url+'/'+path,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(data)})
  const key=random()
  await t.test('serves only UI assets, no server code or file paths',async()=>{
    for(const name of ['','phone','app.mjs','style.css','logo.svg','icons.svg','tray.mjs','project.mjs','connection.mjs','hmac.mjs','400Regular.woff','700Bold.woff']){
      const r=await fetch(url+'/'+name);assert.equal(r.status,200);assert((await r.arrayBuffer()).byteLength>0)
    }
    for(const name of ['server.mjs','package.json','..%2fserver.mjs','check.html'])assert.equal((await fetch(url+'/'+name)).status,404)
  })
  await t.test('blocks unexpected Host, Origin, oversize and uninitialized sessions',async()=>{
    const code=await new Promise((resolve,reject)=>request(url,{headers:{host:'evil.test'}},r=>{r.resume();resolve(r.statusCode)}).on('error',reject).end())
    assert.equal(code,403)
    assert.equal((await post('host',{key},'http://evil.test')).status,403)
    assert.equal((await post('challenge')).status,503)
    assert.equal((await post('host',{key:'a'})).status,400)
    assert.equal((await post('offer',{sdp:'x'.repeat(33000)})).status,413)
  })
  await t.test('offers require matching QR secret and fresh challenge, answers are signed',async()=>{
    const info=await (await post('host',{key,qr:true})).json()
    assert.deepEqual(info.qr,qr(url+'/phone#'+key))
    const {nonce}=await (await post('challenge')).json()
    const sdp='v=0\r\na=fingerprint:TEST\r\n'
    const offer={nonce,sdp,mac:sign(key,'offer:'+nonce+':'+sdp)}
    assert.equal((await post('offer',{...offer,sdp:sdp+'x'})).status,403)
    assert.equal((await post('offer',offer)).status,200)
    assert.equal((await post('offer',offer)).status,409)
    assert.equal((await (await post('host',{key})).json()).pending.mac,offer.mac)
    assert.equal((await (await post('answer',{nonce})).json()).answer,null)
    await post('host',{key,nonce,answer:sdp})
    assert.equal((await (await post('answer',{nonce})).json()).answer.mac,sign(key,'answer:'+nonce+':'+sdp))
    await post('host',{key:random()})
    assert.equal((await post('answer',{nonce})).status,409)
    assert.equal((await post('offer',offer)).status,409)
  })
})
