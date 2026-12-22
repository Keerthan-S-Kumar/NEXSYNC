import assert from 'node:assert/strict'
import {test} from 'node:test'
import {command,Remote} from '../desktop/remote.mjs'
import {targets,readSignal,validAction,cleanAlert,Frames,formatTime} from '../public/features.mjs'
import {pdf} from '../public/paper.mjs'
import {choices} from '../extension/handoff.mjs'
import {readFileSync} from 'node:fs'
import {start} from '../server.mjs'

test('remote allows actions only after approval and times out after ten minutes',async()=>{
  let time=2000
  const scripts=[]
  const r=new Remote(s=>scripts.push(s),()=>time)
  const p={mode:'code',key:'back',action:'press'}
  await assert.rejects(r.action(p),/off/)
  await r.action({...p,action:'allow'})
  await r.action(p)
  assert(scripts[0].includes('com.microsoft.VSCode'))
  await assert.rejects(r.action(p),/moment/)
  time+=300
  await assert.rejects(r.action({...p,mode:'preview'}))
  await r.action(p)
  time+=600000
  await assert.rejects(r.action(p),/off/)
  assert.equal(scripts.length,2)
})
test('OS commands reject forged keys, prototype names and non-targets',()=>{
  for(const bad of ['constructor','__proto__','toString','volume" & return','key code 44',[],null]){
    assert.throws(()=>command('code',bad))
    assert.throws(()=>command(bad,'back'))
    assert(!validAction(bad,'next'))
  }
  for(const mode of Object.keys(targets).filter(k=>k!=='deck')){
    for(const key of ['next','back','quieter','louder','mute'])if(validAction(mode,key)){
      assert.equal(typeof command(mode,key),'string')
    }
  }
})
test('OS actions stop immediately when revoked and report failures',async()=>{
  const r=new Remote(async()=>{throw Error()})
  await r.action({action:'allow',mode:'keynote'})
  await assert.rejects(r.action({action:'press',mode:'keynote',key:'next'}),/permissions/)
  await r.action({action:'stop'})
  await assert.rejects(r.action({action:'press',mode:'keynote',key:'next'}),/off/)
  assert.equal(formatTime(599001),'10:00')
  assert.equal(formatTime(-1),'0:00')
})
test('notification filtering drops sensitive patterns, strips unknown fields and caps lengths',()=>{
  for(const title of ['OTP','one-time code','text 123456','Verification','SECURITY CODE'])assert.equal(cleanAlert({app:'demo',title}),null)
  const n=cleanAlert({app:'demo',title:'x'.repeat(700),body:'no'})
  assert.equal(n.title.length,120);assert(!('body' in n))
})
test('preview frame ordering, framing, maximum size and recovery',()=>{
  const f=new Frames()
  assert(!f.receive({i:1,data:'1234',end:true}))
  assert(!f.receive({i:0,data:'!bad',end:true}))
  assert(!f.receive({i:0,data:'/9j/'+'x'.repeat(12000),end:true}))
  assert(!f.receive({i:0,data:'/9j/'}))
  assert.equal(f.receive({i:1,data:'YWJj',end:true}),'/9j/YWJj')
  for(let i=0;i<25;i++)assert(!f.receive({i,data:'/9j/',end:i===24}))
})
test('extension only offers safe web URLs and explicit text or time handoff',()=>{
  assert.throws(()=>choices({url:'javascript:alert(1)'}))
  assert.throws(()=>choices({url:'https://password:secret@example.org/'}))
  const r=choices({url:'https://www.youtube.com/watch?v=abc',seconds:83.7,selected:'line one',anchor:'line - two'})
  assert.equal(r.length,4)
  assert.equal(r[1][1],'line one');assert.equal(r[2][1].endsWith('text=line%20%2D%20two'),true)
  assert.equal(r[3][1],'https://www.youtube.com/watch?v=abc&t=83s')
  assert.equal(choices({url:'https://youtube.com.evil.org/',seconds:10}).length,1)
})
test('PDF page limits, rotation and cross-reference offsets',async()=>{
  const jpg={width:256,height:120,bytes:Uint8Array.of(255,216,255,217)}
  assert.throws(()=>pdf([]));assert.throws(()=>pdf(Array(21).fill(jpg)))
  assert.throws(()=>pdf([{...jpg,width:1.1}]))
  const data=Buffer.from(await pdf([jpg,{...jpg,height:300}]).arrayBuffer()).toString('latin1')
  assert(data.includes('/Count 2'));assert(data.includes('842 595'));assert(data.includes('595 842'))
  const index=Number(data.split('startxref\n')[1].split('\n')[0])
  const offsets=data.slice(index).split('\n')
  assert.equal(offsets[0],'xref')
  for(let i=1;i<=8;i++)assert(data.slice(parseInt(offsets[i+2],10)).startsWith(i+' 0 obj'))
})
test('QR invite accepts canonical private addresses only',()=>{
  const url='http://192.168.1.200:42420/phone#'+'f'.repeat(40)
  assert.equal(readSignal(url).port,42420)
  for(const ip of ['127.0.0.1','10.00.1.2','8.8.8.8','192.168.1.333','10.1.1.2@domain.com','169.254.0.1','172.32.0.1'])assert.equal(readSignal(url.replace('192.168.1.200',ip)),null)
  assert.equal(readSignal(url.replace('42420','65536')),null)
})
test('all workspace imports and studio assets are served, never local adapter code',async t=>{
  const port=38000+Math.floor(Math.random()*5000)
  const stop=await start({port,localOnly:true})
  t.after(stop)
  const origin='http://127.0.0.1:'+port
  const seen=new Set()
  async function check(name){
    if(seen.has(name))return
    seen.add(name)
    const r=await fetch(origin+'/'+name)
    assert.equal(r.status,200,name)
    const str=await r.text()
    for(const [,next] of str.matchAll(/from '\.\/([^']+)'/g))await check(next)
  }
  await check('app.mjs');await check('studio.css')
  assert.equal((await fetch(origin+'/desktop/remote.mjs')).status,404)
  assert.equal((await fetch(origin+'/assist',{method:'POST',headers:{origin,'content-type':'application/json'},body:'{"action":"allow","mode":"sound"}'})).status,403)
})
test('native asset root, permissions and remote checks are included in package',()=>{
  const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
  assert(read('android/app/build.gradle').includes('../../public'))
  const manifest=read('android/app/src/main/AndroidManifest.xml')
  assert(manifest.includes('mediaProjection'));assert(!manifest.includes('READ_SMS'))
  const ext=JSON.parse(read('extension/manifest.json'))
  assert.deepEqual(ext.permissions,['activeTab','scripting'])
  assert(!ext.host_permissions.includes('<all_urls>'))
})
