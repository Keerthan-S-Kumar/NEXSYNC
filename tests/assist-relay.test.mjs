import test from 'node:test'
import assert from 'node:assert/strict'
import {digest,rankText} from '../public/assist.mjs'
import {LocalAI} from '../desktop/ai.mjs'
import {LocalChannel,lanPrefix} from '../public/lan.mjs'
import {RelaySession} from '../desktop/relay.mjs'
import {sign} from '../public/hmac.mjs'
const sample='A trie stores prefixes. Common prefixes share nodes. Review prefix search by Friday. A trie stores prefixes.'
test('built-in Assist selects distinct source sentences and extracts the stated task',()=>{
  assert.equal(rankText(sample).length,3)
  assert(digest(sample,'summary').includes('prefix'))
  assert.equal(digest(sample,'tasks'),'☐ Review prefix search by Friday.')
  assert.equal(digest('Water is a liquid.','tasks'),'')
  assert.match(digest('A dictionary stores words.','cards'),/_____.*\nAnswer:/)
  assert.match(digest('ಸಂಗೀತ ಒಂದು ಕಲೆ.','summary'),/ಸಂಗೀತ/)
  assert.throws(()=>digest('x'.repeat(4001),'summary'))
  assert.throws(()=>digest('   ','cards'))
})
test('local model adapter checks actual installed weights, limits output and unloads after use',async()=>{
  const calls=[],model='example:tiny'
  const ai=new LocalAI(async(url,options)=>{
    calls.push([url,options])
    return {ok:true,json:async()=>url.endsWith('/tags')?{models:[{name:model,size:100000000},{name:'big:cloud',size:900000000}]}:url.endsWith('/show')?{model_info:{'general.architecture':'llama'}}:{message:{content:'  • Prepare notes.  '}}}
  })
  assert.deepEqual(await ai.action({op:'models'}),{models:[model]})
  assert.deepEqual(await ai.action({op:'generate',model,text:sample,mode:'summary'}),{text:'• Prepare notes.'})
  const payload=JSON.parse(calls.at(-1)[1].body)
  assert.equal(payload.keep_alive,0);assert.equal(payload.options.num_ctx,2048)
  assert(calls.every(([url])=>url.startsWith('http://127.0.0.1:11434/api/')))
  await assert.rejects(ai.action({op:'generate',model:'absent',text:sample,mode:'tasks'}),/installed/)
  await assert.rejects(ai.action({op:'generate',model:'big:cloud',text:sample,mode:'tasks'}))
})
test('remote model aliases are blocked before source text is submitted',async()=>{
  const seen=[]
  const ai=new LocalAI(async(url)=>{
    seen.push(url)
    return {ok:true,json:async()=>url.endsWith('/tags')?{models:[{name:'alias',size:77000000}]}:{remote_host:'example',model_info:{'general.architecture':'x'}}}
  })
  await assert.rejects(ai.action({op:'generate',model:'alias',text:sample,mode:'cards'}),/weights installed/)
  assert.equal(seen.length,2);assert.equal(ai.busy,false)
})
const setup=()=>({key:'4'.repeat(40),nonce:'5'.repeat(40),offer:lanPrefix+'6'.repeat(40),answer:lanPrefix+'7'.repeat(40)})
async function wait(test){for(let i=0;i<100;i++){if(test())return;await new Promise(r=>setTimeout(r,30))}throw Error('Delivery timed out')}
test('encrypted fallback delivers in order across a lost response and accepts reverse binary data',async t=>{
  const config=setup(),r=new RelaySession(config.key,config.nonce,config.offer,config.answer)
  let dropped=false;const ciphertext=[]
  function peer(host){
    const channel=new LocalChannel({...config,host,post:async(path,body)=>{
      ciphertext.push(...body.frames)
      const [status,reply]=r.poll(body,host);assert.equal(status,200)
      if(host&&body.frames.length&&!dropped){dropped=true;throw Error('Lost response')}
      return reply
    }})
    t.after(()=>channel.close());return channel
  }
  const mac=peer(true),phone=peer(false),onMac=[],onPhone=[]
  mac.onmessage=m=>onMac.push(m.data);phone.onmessage=m=>onPhone.push(m.data)
  mac.start();phone.start()
  mac.send('original source note');mac.send('second note');phone.send(Uint8Array.from([7,42,255]))
  await wait(()=>onPhone.length===2&&onMac.length===1&&mac.pending.length===0)
  assert.equal(dropped,true);assert.deepEqual(onPhone,['original source note','second note'])
  assert.deepEqual([...new Uint8Array(onMac[0])],[7,42,255])
  assert(ciphertext.every(x=>!atob(x).includes('source note')))
})
test('relay rejects invalid proof, cross-interface host calls, stale requests and expired peers',()=>{
  const c=setup();let now=1000
  const relay=new RelaySession(c.key,c.nonce,c.offer,c.answer,()=>now)
  const b={id:relay.id,role:'host',rpc:1,first:0,read:0,frames:[],proof:'bad'}
  assert.equal(relay.poll(b,true)[0],403)
  b.proof=sign(relay.keys.host,'1|0|0|0')
  assert.equal(relay.poll(b,false)[0],403);assert.equal(relay.poll(b,true)[0],200)
  assert.equal(relay.poll(b,true)[0],409)
  now+=45001;assert.equal(relay.poll(b,true)[0],409)
})
test('modified ciphertext closes the receiving channel without delivering plaintext',async t=>{
  const c=setup(),r=new RelaySession(c.key,c.nonce,c.offer,c.answer)
  const peer=host=>new LocalChannel({...c,host,post:async(_,body)=>{
    const [s,reply]=r.poll(body,host);assert.equal(s,200)
    if(!host&&reply.messages.length)reply.messages[0]=(reply.messages[0][0]==='A'?'B':'A')+reply.messages[0].slice(1)
    return reply
  }})
  const a=peer(true),b=peer(false);t.after(()=>{a.close();b.close()})
  let delivered=false;b.onmessage=()=>{delivered=true}
  a.start();b.start();a.send('important')
  await wait(()=>b.readyState==='closed')
  assert.equal(delivered,false)
})
test('authenticated revocation purges queued data and notifies only authenticated session polls',()=>{
  const c=setup(),relay=new RelaySession(c.key,c.nonce,c.offer,c.answer)
  const phone=relay.keys.phone,host=relay.keys.host,id=relay.id
  const request={id,role:'host',rpc:1,first:0,read:0,frames:['x'.repeat(32)],proof:sign(host,'1|0|0|1')}
  assert.equal(relay.poll(request,true)[0],200)
  assert.equal(relay.poll({id,role:'phone',forget:true,proof:'wrong'},false)[0],403)
  assert.equal(relay.queues.host.packets.length,1)
  const cmd={id,role:'phone',forget:true,proof:sign(phone,'forget|'+id)}
  assert.deepEqual(relay.poll(cmd,false),[200,{proof:sign(phone,'forgot|'+id)}])
  assert.equal(relay.queues.host.packets.length,0)
  assert.deepEqual(relay.poll(cmd,false),[200,{proof:sign(phone,'forgot|'+id)}])
  const read={id,role:'host',rpc:2,first:1,read:0,frames:[],proof:sign(host,'2|1|0|0')}
  assert.deepEqual(relay.poll(read,true),[200,{forgotten:true,proof:sign(host,'retired|2')}])
  assert.equal(relay.poll({...read,proof:'bad'},true)[0],403)
})
