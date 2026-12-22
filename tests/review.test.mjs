// Exercise both clients from the actual exported file. Fake DOM nodes only model the APIs
// this test needs. This is a JS integration test. Layout and real browser APIs need Chrome.
import test from 'node:test'
import assert from 'node:assert/strict'
import {runInNewContext} from 'node:vm'
import {execFileSync} from 'node:child_process'
import {readFileSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
const wait=ms=>new Promise(r=>setTimeout(r,ms))
async function until(check){
  for(let n=0;n<100;n++){if(check())return;await wait(5)}
  throw Error('No response from client')
}
function mount(html,role,port){
  const nodes=new Map(),events={},errors=[]
  const context={fillRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){}}
  function el(){
    return {value:'',style:{},classList:{add(){},toggle(){},remove(){}},getContext(){return context},
      setPointerCapture(){},getBoundingClientRect(){return {width:200,height:120,left:0,top:0}},
      toBlob(cb){cb(new Blob([role+' image'],{type:'image/png'}))},
      setAttribute(){},removeAttribute(){},focus(){},click(){},showModal(){this.open=true},close(){this.open=false},
      replaceChildren(){},scrollIntoView(){},querySelector(){return el()},firstElementChild:{},lastElementChild:{},
      set innerHTML(h){this.html=h;add(h)},get innerHTML(){return this.html||''}}
  }
  function add(html){for(const [,id] of html.matchAll(/\sid="([\w-]+)"/g))if(!nodes.has(id))nodes.set(id,el())}
  add(html)
  const $=id=>nodes.get(id)
  const parent={postMessage(){}}
  const env={name:role,location:{pathname:'/demo'},parent,navigator:{},document:{
    body:el(),getElementById:$,querySelector(){return el()},querySelectorAll(){return []},createElement:el},
    addEventListener(k,f){events[k]=f},scrollTo(){},crypto:globalThis.crypto,Blob,ArrayBuffer,Uint8Array,URL,
    TextEncoder,TextDecoder,atob,btoa,setInterval(){},setTimeout(){},clearTimeout(){},console:{error:e=>errors.push(e)}}
  env.window=env
  const code=html.split('<script>')[1].split('</script>')[0]
  runInNewContext(code,env)
  const action=async(id,key)=>$(id).onclick({target:{closest:()=>({dataset:{action:key,tab:key}})}})
  return {$,action,errors,connect(){events.message({source:parent,ports:[port],data:'connect'})}}
}
test('standalone review pairs two in-memory clients and transfers a note, link, file, sketch and slideshow controls',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'nexsync-')),file=join(dir,'review.html')
  const code=fileURLToPath(new URL('../scripts/review.mjs',import.meta.url))
  execFileSync(process.execPath,[code,file])
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const outer=readFileSync(file,'utf8')
  const html=Buffer.from(outer.match(/atob\('([a-zA-Z0-9+/=]+)'\)/)[1],'base64').toString('utf8')
  assert(!html.includes('src="/app.mjs"'))
  assert(!html.includes('href="/style.css"'))
  const {port1,port2}=new MessageChannel()
  t.after(()=>{port1.close();port2.close()})
  const mac=mount(html,'mac',port1),phone=mount(html,'phone',port2)
  await wait(5)
  assert.deepEqual(mac.errors,[]);assert.deepEqual(phone.errors,[])
  mac.connect();phone.connect();await wait(20)
  assert.equal(mac.$('state').textContent,'Connected')
  await phone.$('note').onclick()
  phone.$('entry').value='<b>Phone note</b> 👋'
  await phone.action('body','send')
  await until(()=>mac.$('items').innerHTML.includes('&lt;b&gt;Phone note'))
  await mac.$('link').onclick()
  mac.$('entry').value='https://example.org/study'
  await mac.action('body','send')
  await until(()=>phone.$('items').innerHTML.includes('https://example.org/study'))
  await phone.$('files').onchange({target:{files:[new File(['x'.repeat(35001)],'ABC.pdf',{type:'application/pdf'})]}})
  await until(()=>mac.$('items').innerHTML.includes('ABC.pdf'))
  await phone.action('sections','create')
  assert.equal(phone.$('create').hidden,false)
  const canvas=phone.$('paper')
  canvas.onpointerdown({clientX:1,clientY:2,isPrimary:true})
  canvas.onpointermove({clientX:20,clientY:21,isPrimary:true})
  canvas.onlostpointercapture()
  await phone.action('create','sketch')
  await until(()=>mac.$('items').innerHTML.includes('Sketch-'))
  await mac.action('sections','remote')
  await mac.action('remote','allow-deck')
  await until(()=>phone.$('remote').innerHTML.includes('End session'))
  assert.equal(mac.$('slideNum').textContent,'1 / 1')
  await phone.action('remote','next')
  await phone.action('remote','stop')
  await until(()=>mac.$('remote').innerHTML.includes('Allow for 10 min'))
  assert.equal(mac.$('count').textContent,4)
})
