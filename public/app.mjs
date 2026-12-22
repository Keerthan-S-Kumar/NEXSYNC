import {archive} from './archive.mjs'
import {assistPanel} from './assist.mjs'
import {studio} from './studio.mjs'
import {CaptureFolder,linkJPEG,replaceJPEG,writeFile} from './project.mjs'
import {Connection,random} from './connection.mjs'
import {Stream,openDB,item,checkSpace,safeName,isURL,limit} from './tray.mjs'

const $=id=>document.getElementById(id)
const icon=k=>'<svg aria-hidden="true"><use href="/icons.svg#'+k+'"/></svg>'
for(const el of document.querySelectorAll('[data-icon]'))el.innerHTML=icon(el.dataset.icon)
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const btn=(key,label,kind='')=>'<button class="'+kind+'" data-action="'+key+'">'+label+'</button>'
const tool=(key,k,label,active='')=>'<button class="icon '+active+'" data-action="'+key+'" title="'+label+'" aria-label="'+label+'">'+icon(k)+'</button>'
const size=n=>n<1024?n+' B':n<1048576?Math.ceil(n/1024)+' KB':(n/1048576).toFixed(1)+' MB'

const img=b=>b && ['image/png','image/jpeg','image/webp','image/gif'].includes(b.type)
let timer,progressTimer,transfer
function notify(s){
  const el=$('modal').open?$('alert'):$('toast')
  el.textContent=s;el.hidden=false;clearTimeout(timer)
  timer=setTimeout(()=>{el.hidden=true;$('toast').hidden=true},3600)
}
function progress(n,total,word){
  const now=Date.now()
  if(!transfer||transfer.word!==word||transfer.total!==total||transfer.bytes>=n)
    transfer={word,total,start:now,last:0,bytes:0}
  transfer.bytes=n
  if(n!==total&&now-transfer.last<100)return
  transfer.last=now
  const seconds=(now-transfer.start)/1000
  const speed=seconds>.25?' · '+size(Math.round(n/seconds))+'/s':''
  const el=$('progress');el.hidden=false
  el.firstElementChild.textContent=word+' · '+size(n)+' of '+size(total)+speed
  el.lastElementChild.value=Math.round(n/total*100)
  clearTimeout(progressTimer)
  if(n===total)progressTimer=setTimeout(()=>el.hidden=true,650)
}
function run(fn){
  return async(...args)=>{try{return await fn(...args)}catch(e){if(e.name!=='AbortError')notify(e.message||'Something went wrong.')}}
}
let dialogURL
function revoke(){if(dialogURL)URL.revokeObjectURL(dialogURL);dialogURL=null}
function close(){revoke();$('modal').close()}
$('close').onclick=close
$('modal').oncancel=revoke
function dialog(title,html,actions={}){
  revoke()
  $('dialogTitle').textContent=title
  $('body').innerHTML=html+'<p id="alert" class="danger" role="alert" hidden></p>'
  $('body').onclick=run(async e=>{
    const k=e.target.closest('button')?.dataset.action
    if(k&&Object.hasOwn(actions,k))await actions[k]()
  })
  if(!$('modal').open)$('modal').showModal()
}
async function copy(text){
  if(window.NexsyncDevice){window.NexsyncDevice.copy(text);notify('Copied on your phone');return}
  try{await navigator.clipboard.writeText(text)}catch{
    const t=document.createElement('textarea')
    const container=$('modal').open?$('body'):document.body
    container.append(t);t.value=text;t.select()
    const ok=document.execCommand('copy');t.remove()
    if(!ok){dialog('Copy manually','<textarea readonly rows="6">'+esc(text)+'</textarea>');$('body').querySelector('textarea').select();return}
  }
  notify('Copied to clipboard')
}
async function saveAndroid(b,name){
  const bridge=window.NexsyncDevice
  if(!bridge.beginSave(safeName(name),b.size))throw Error('Another download is busy.')
  for(let pos=0;pos<b.size;pos+=49152){
    const block=new Uint8Array(await b.slice(pos,pos+49152).arrayBuffer())
    if(!bridge.block(btoa(String.fromCharCode(...block))))throw Error('Could not save this file.')
  }
  bridge.finishSave()
}
function download(b,name){
  if(window.NexsyncDevice){saveAndroid(b,name).catch(e=>notify(e.message));return}
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([b],{type:'application/octet-stream'}))
  a.download=safeName(name);document.body.append(a);a.click();a.remove()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
let assist,toolsUI,cfg,host,db,conn,wire,status={},current='',filter='All',items=[],request=null,shot=null
let folder=null
let writing=Promise.resolve()
const previous=new Map(),projects=new Map(),pulls=new Map(),pending=new Map()
const online=()=>conn?.state==='online'
const find=id=>items.find(a=>a.id===id)
function canSend(){if(!host&&!online())throw Error('Reconnect to your computer first.')}
function showStatus(next){
  const {state,code,known,qr}=next
  const key=[state,code,known,!!qr].join('/')
  if(key===current)return
  current=key;status=next
  document.body.classList.toggle('online',state==='online')
  $('state').textContent=({revoking:'Forgetting',online:'Connected',waiting:'Not paired',approve:'Approval needed',confirm:'Check your computer',scan:'Not paired',connecting:'Connecting',reconnecting:'Reconnecting',busy:'Session busy'})[state]||'Offline'
  $('add').disabled=!host&&state!=='online'
  const codeBox='<div class="paircode">'+esc(code)+'</div>'
  const retry=btn('retry',icon('RefreshCw')+' Retry')
  const forget=btn('forget','Forget device')
  const modes={
    revoking:['Forgetting device','Clearing this pairing.'],
    waiting:['Pair your phone','Scan with your phone camera on the same trusted Wi-Fi. Pairing shares this whole tray.'],
    approve:['Pair this phone?','Only approve if the code matches your phone.',codeBox,btn('reject','Decline')+btn('approve','Approve','primary')],
    confirm:['Check your computer','Compare these digits and approve on your computer.',codeBox],
    online:[host?'Phone connected':'Computer connected','Files, links and captures are shared in this tray.',null,(host&&window.showDirectoryPicker&&!cfg.check?btn('folder','Project folder'):'')+btn('manage','Manage device')],
    reconnecting:['Waiting for your '+(host?'phone':'computer'),'Open NEXSYNC on both devices on the same Wi-Fi.',null,retry+forget],
    connecting:['Connecting…','Keep both tabs open.'],
    network:['No Wi-Fi address','Join a private network and restart NEXSYNC on your computer. You can still use the tray.'],
    offline:['Connection paused','Check that NEXSYNC is running on your computer. Retrying automatically.',null,retry+(known?forget:'')],
    busy:['Session busy','Close duplicate NEXSYNC tabs. Wait a moment or refresh the pairing code on your computer.',null,retry],
    scan:['Scan a fresh code','On your computer, open NEXSYNC. If a phone is already paired, forget it first. Scan the new QR code.'],
    unsupported:['Browser not supported','Use a recent version of Chrome with WebRTC enabled.']
  }
  let [title,desc,mid,controls]=modes[state]
  if(cfg.demo&&state==='online'){
    title='Preview connected'
    desc='Try a note, sketch or file. This preview stays in the current window.'
    controls=btn('example','Try a sample note')
  }
  const devices='<div class="devices"><span>'+icon('Laptop')+'</span>'+icon('CheckCheck')+'<span>'+icon('Smartphone')+'</span></div>'
  if(state==='waiting'&&qr){
    mid='<svg class="qr" aria-label="Phone pairing QR code" viewBox="0 0 '+qr.size+' '+qr.size+'"><path d="'+qr.path+'"/></svg><div class="row">'+btn('copy',icon('Link2')+' Copy link','plain')+tool('refresh','RefreshCw','New QR code')+'</div>'
    if(cfg.localOnly){
      desc='Loopback test · Open the phone view in a second tab.'
      mid+='<a id="testphone" target="_blank" rel="noopener" href="'+pairingLink()+'">Open phone view</a>'
    }
  }
  if(window.NexsyncDevice&&!known&&state==='scan'){
    title='Pair with your computer';desc='Open NEXSYNC on your computer and scan its code using this app.';controls=btn('scan','Scan QR code','primary')
  }
  if(state==='approve'||state==='confirm')toolsUI?.open('home')
  $('pair').innerHTML=(state==='online'?devices:'')+'<h2>'+title+'</h2><p>'+desc+'</p>'+(mid||'')+(controls?'<div class="controls row">'+controls+'</div>':'')
}
function pairingLink(){return 'http://'+cfg.ip+':'+cfg.port+'/phone#'+conn.key}
$('pair').onclick=run(async e=>{
  const action=e.target.closest('button')?.dataset.action
  if(action==='example'){
    compose(false)
    $('entry').value='Lab report · Add the circuit sketch and check Figure 2 before submission.'
  }
  if(action==='folder')chooseFolder()
  if(action==='scan')window.NexsyncDevice.scan()
  if(action==='approve')conn.approve()
  if(action==='retry')conn.reset()
  if(action==='forget')forget()
  if(action==='manage')settings()
  if(action==='refresh'||action==='reject')conn.reset(true)
  if(action==='copy')await copy(pairingLink())
})
function stopFolder(){
  for(const [id,p] of projects)if(p.session)projects.delete(id)
  folder=null;$('folderBar').hidden=true
}
$('stopFolder').onclick=stopFolder
function chooseFolder(){
  if(folder)return notify('Stop the current folder session first.')
  dialog('Project folder','<p>Automatically save new phone captures as numbered JPEGs in a folder you select. Stops after 30 minutes, 50 photos or a disconnect. Only Desktop-requested retakes can update those files.</p><input id="prefix" value="Figure" maxlength="36" aria-label="Filename prefix"><div class="controls">'+btn('choose','Choose folder','primary')+'</div>',{
    async choose(){
      const dir=await window.showDirectoryPicker({id:'nexa-project',mode:'readwrite'})
      if(!online())throw Error('Reconnect and try again.')
      folder=new CaptureFolder(dir,$('prefix').value)
      $('folderTitle').textContent='Saving captures to '+dir.name+' · '+folder.label
      $('folderBar').hidden=false;close()
    }
  })
}
setInterval(()=>{if(folder&&!folder.active()){stopFolder();notify('Project session ended')}},1500)
function forget(){
  dialog('Forget this device?','<p>Disconnect both tabs and require a new pairing code. The computer keeps its tray. Downloads on either device will remain.</p><div class="controls">'+btn('go','Forget device','primary')+btn('cancel','Cancel')+'</div>',{go(){close();conn.forget()},cancel:close})
}
let quietMotion=false
try{quietMotion=localStorage.getItem('nexa-quiet-motion')==='1'}catch{}
document.body.classList.toggle('quiet',quietMotion)
const hero=$('drop')
if(window.matchMedia?.('(hover: hover) and (pointer: fine)').matches){
  hero.onpointermove=e=>{
    if(quietMotion||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return
    const r=hero.getBoundingClientRect()
    hero.style.setProperty('--ry',((e.clientX-r.left)/r.width*15-7.5).toFixed(1)+'deg')
    hero.style.setProperty('--rx',(4-(e.clientY-r.top)/r.height*8).toFixed(1)+'deg')
  }
  hero.onpointerleave=()=>{hero.style.removeProperty('--rx');hero.style.removeProperty('--ry')}
}
function appearanceControls(){
  document.getElementById('appearanceChoice').value=window.NexsyncAppearance.mode
  const input=$('quietMotion')
  input.checked=quietMotion
  input.onchange=()=>{
    quietMotion=input.checked;document.body.classList.toggle('quiet',quietMotion)
    try{localStorage.setItem('nexa-quiet-motion',quietMotion?'1':'0')}catch{}
  }
}
const appearanceFields='<label class="appearance-setting">Appearance<select data-appearance id="appearanceChoice"><option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option></select></label>'+'<label class="motionLabel"><input id="quietMotion" type="checkbox"> Reduce interface motion</label>'
function settings(){
  if(cfg.demo){
    dialog('Interactive preview','<p>Two views of the app are connected in this browser. No network, phone or operating system access is simulated outside the page. Refresh to clear both trays.</p>'+appearanceFields)
    appearanceControls()
    return
  }
  const used=items.reduce((s,i)=>s+i.size,0)
  dialog('Workspace settings','<p><strong>'+esc($('state').textContent)+'</strong> · '+(host?'Desktop workspace':'Phone companion')+(online()&&conn.transport?' · '+esc(conn.transport):'')+'</p>'+
    '<p>'+items.length+' of 100 items · '+size(used)+' of 500 MB<br>100 MB per file. Tray items stay in the computer browser until removed or browser data is cleared.</p>'+
    '<p>Anyone you pair can access the entire tray. Use private Wi-Fi. Browser pairing uses HTTP. The Android app bundles its own interface. Transfers use WebRTC or an encrypted local channel.</p>'+
    (host?'<p>Project links · '+projects.size+' active in this tab<br>Linked retakes update the chosen JPEG on this computer.</p>':'')+
    '<div class="controls">'+(status.known?btn('forget','Forget device'):host?btn('new','New pairing code'):'')+
    (host?btn('clear','Clear tray','danger'):'')+(projects.size?btn('unlink','Unlink projects'):'')+'</div>'+appearanceFields+'<p>NEXSYNC · 0.11.0</p>',{
      forget,new(){close();conn.reset(true)},unlink(){stopFolder();projects.clear();close();notify('Project files unlinked')},
      clear(){dialog('Clear the entire tray?','<p>This removes every item, including pins, from the shared tray. Saved project files and downloads stay on disk.</p><div class="controls">'+btn('yes','Clear tray','primary')+btn('no','Cancel')+'</div>',{
        yes:()=>mutate(async()=>{await db('clear');items=[];stopFolder();projects.clear();previous.clear();request=null;showRequest();broadcast();close();draw()}),no:close})}
    })
  appearanceControls()
}
$('settings').onclick=settings
$('status').onclick=()=>{toolsUI?.open('home');if(status.known)settings();else $('pair').scrollIntoView({block:'center',behavior:'smooth'})}
$('help').onclick=()=>dialog('Using NEXSYNC','<ol><li>Keep the computer and phone on the same trusted Wi-Fi with NEXSYNC open on both.</li><li>Scan the QR with your phone and compare the six digits before approving. Pairing shares the whole tray.</li><li>Drop files or paste an image. Tap a file to preview or download it. Use Text or Link to share a snippet.</li><li>Choose Live capture on the computer, then tap Take photo on the phone. Link the JPEG to a project from the computer preview to keep retakes in sync.</li></ol><p>Use / to search, N for text, L for a link or Ctrl/⌘ + Enter to share a note. Close both tabs and stop the computer launcher to end the session.</p>')

const urls=new Map(),chosen=new Set()
let selecting=false,visible=[],packing=false
function updateSelection(){
  $('selection').hidden=!selecting
  $('selected').textContent=packing?'Preparing…':chosen.size+' selected'
  $('toggleAll').textContent=visible.length&&visible.every(i=>chosen.has(i.id))?'Deselect visible':'Select visible'
  $('toggleAll').disabled=packing||!visible.length
  $('archive').disabled=packing||!chosen.size
  $('batch').disabled=packing
}
$('batch').onclick=()=>{
  selecting=!selecting;chosen.clear()
  $('batch').innerHTML=selecting?'Done':icon('CheckCheck')+' Select'
  draw()
}
$('toggleAll').onclick=()=>{
  const all=visible.every(i=>chosen.has(i.id))
  for(const i of visible)all?chosen.delete(i.id):chosen.add(i.id)
  draw()
}
$('archive').onclick=run(async()=>{
  if(packing||!chosen.size)return
  const rows=items.filter(i=>chosen.has(i.id))
  packing=true;draw()
  try{
    const file=await archive(rows,(n,total)=>$('selected').textContent=n+' / '+total)
    download(file,'NEXSYNC-'+Date.now()+'.zip')
    notify('ZIP prepared · '+rows.length+' items')
  }finally{packing=false;draw()}
})
$('sort').onchange=draw
window.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.altKey||e.metaKey||e.repeat||$('modal').open||$('home').hidden||e.target.closest('textarea,input,select,[contenteditable]'))return
  const id={'/':'search',n:'note',l:'link',Escape:selecting&&!packing?'batch':null}[e.key]
  if(id){e.preventDefault();id==='search'?$('search').focus():$(id).click()}
})
const labels=['All','Files','Text','Links','Captures','Pinned']
function draw(){
  for(const [id,entry] of urls)if(find(id)?.blob!==entry.blob){URL.revokeObjectURL(entry.url);urls.delete(id)}
  for(const id of chosen)if(!find(id))chosen.delete(id)
  if(!items.length&&selecting){selecting=false;$('batch').innerHTML=icon('CheckCheck')+' Select'}
  $('batch').hidden=!host||!items.length
  $('capacity').value=items.reduce((s,a)=>s+a.size,0)
  $('count').textContent=items.length
  $('usage').textContent=size(items.reduce((s,a)=>s+a.size,0))+' of 500 MB'
  $('tabs').innerHTML=labels.map(l=>'<button aria-pressed="'+(l===filter)+'">'+l+'</button>').join('')
  const query=$('search').value.toLowerCase().trim()
  const kinds={Files:'file',Text:'note',Links:'link',Captures:'capture'}
  const list=items.filter(i=>(filter==='All'||(filter==='Pinned'?i.pin:kinds[filter]===i.kind))&&(i.text||i.name).toLowerCase().includes(query))
    .sort((a,b)=>(Number(!!b.pin)-Number(!!a.pin))||($('sort').value==='old'?a.at-b.at:$('sort').value==='big'?b.size-a.size:$('sort').value==='name'?a.name.localeCompare(b.name):b.at-a.at))
  visible=list;updateSelection()
  $('items').innerHTML=list.length?list.map(i=>{
    let tile=icon(({file:'File',note:'Type',link:'Link2',capture:'Camera'})[i.kind])
    if(img(i.blob)&&i.size<12000000){
      if(!urls.has(i.id))urls.set(i.id,{blob:i.blob,url:URL.createObjectURL(i.blob)})
      const {url}=urls.get(i.id);tile='<img alt="" loading="lazy" src="'+url+'">'
    }
    const meta=[i.source,i.text?(i.kind==='note'?'Text':'Link'):size(i.size),i.kind==='capture'?'v'+i.version:null,new Date(i.at).toLocaleString([],new Date(i.at).toDateString()===new Date().toDateString()?{hour:'2-digit',minute:'2-digit'}:{day:'numeric',month:'short'})].filter(Boolean)
    return '<article class="row item" data-id="'+esc(i.id)+'">'+(selecting?'<input type="checkbox" class="tick" aria-label="Select '+esc(i.name)+'" '+(packing?'disabled ':'')+(chosen.has(i.id)?'checked':'')+'>':'')+'<button class="preview" data-action="view"><span class="tile '+i.kind+'">'+tile+'</span><span class="copy"><strong>'+esc(i.name)+'</strong><small>'+esc(meta.join(' · '))+'</small></span></button><div class="row">'+
      tool('pin',i.pin?'PinOff':'Pin',i.pin?'Unpin':'Pin',i.pin?'active':'')+(i.text?tool('copy','Copy','Copy'):tool('download','Download','Download'))+tool('view','MoreHorizontal','Details')+'</div></article>'
  }).join(''):'<div class="empty">'+icon(items.length?'Search':'Inbox')+'<h3>'+(items.length?'No matching items':'Your tray is empty')+'</h3>'+(items.length?'Try another tab or search.':'Files, text and links you share will appear here.')+'</div>'
}
$('tabs').onclick=e=>{if(e.target.tagName==='BUTTON'){filter=e.target.textContent;draw()}}
$('search').oninput=draw
$('items').onclick=run(async e=>{
  const i=find(e.target.closest('article')?.dataset.id)
  if(!i)return
  if(e.target.classList.contains('tick')){
    e.target.checked?chosen.add(i.id):chosen.delete(i.id);updateSelection();return
  }
  const a=e.target.closest('button')?.dataset.action
  if(a==='view')view(i)
  if(a==='download')get(i)
  if(a==='copy')await copy(i.text)
  if(a==='pin'){
    if(host)await pin(i.id)
    else if(!conn.send({op:'pin',id:i.id}))notify('Reconnect to your computer.')
  }
})
function view(i){
  const capture=i.kind==='capture',project=projects.get(i.id)
  let body=i.text?'<pre>'+esc(i.text)+'</pre>':'<p>'+size(i.size)+' · '+esc(i.source)+(capture?' · Version '+i.version:'')+'</p>'
  let url
  if(img(i.blob)){url=URL.createObjectURL(i.blob);body+='<img alt="Preview" src="'+url+'">'}
  if(project)body+='<p>Linked to '+esc(project.handle.name)+'. Retakes update this file while this tab is open.</p>'
  const controls=(i.text?btn('copy',icon('Copy')+' Copy','primary'):btn('get',icon('Download')+' Download','primary'))+
    (i.kind==='link'&&isURL(i.text)?'<a href="'+esc(i.text)+'" rel="noopener noreferrer" target="_blank">Open link ↗</a>':'')+
    (host&&i.kind==='file'&&window.showSaveFilePicker?btn('saveAs','Save to project'):'')+
    (i.kind==='note'?btn('ai',icon('WandSparkles')+' Open in Assist'):'')+
    (capture?btn('retake','Retake'):'')+
    (capture&&host?btn('project',project?'Unlink project':'Link to project')+btn('md','Copy Markdown')+(previous.has(i.id)?btn('undo','Undo retake'):''):'')+
    (host?btn('remove','Remove','danger'):'')
  dialog(i.name,body+'<div class="controls">'+controls+'</div>',{
    ai(){close();toolsUI.open('intelligence');assist.use(i)},copy:()=>copy(i.text),get(){close();get(i)},retake(){close();capturePhoto(i.id)},
    saveAs:async()=>{
      const handle=await window.showSaveFilePicker({id:'nexa-project',suggestedName:i.name})
      if((await handle.getFile()).size)throw Error('Choose a new filename to keep your existing files.')
      await writeFile(handle,i.blob);close();notify('Saved to '+handle.name)
    },
    project:async()=>{if(project)projects.delete(i.id);else await linkProject(i);view(i)},
    md:()=>copy('![Capture]('+encodeURIComponent(project?.handle.name||i.name)+')'),
    undo:()=>mutate(async()=>{
      const old=previous.get(i.id)
      if(!old||find(i.id)!==i)return
      const restored={...i,blob:old.blob,size:old.size,version:i.version+1,at:Date.now()}
      await commit(restored);previous.delete(i.id);close();await syncProject(restored)
    }),
    remove(){dialog('Remove item?','<p>'+esc(i.name)+' will be removed from both trays. Saved files will remain.</p><div class="controls">'+btn('yes','Remove','primary')+btn('no','Cancel')+'</div>',{no:close,yes:()=>mutate(async()=>{
      await db('delete',i.id);items=items.filter(a=>a.id!==i.id);projects.delete(i.id);previous.delete(i.id)
      if(request?.id===i.id)cancelRequest()
      close();draw();broadcast()
    })})}
  })
  dialogURL=url
}
function get(i){
  if(i.blob)return download(i.blob,i.name)
  canSend()
  const token=random()
  if(!conn.send({op:'pull',id:i.id,token}))throw Error('Reconnect to download.')
  pulls.set(token,i)
  notify('Fetching from your computer…')
}
function mutate(fn){
  const next=writing.then(fn)
  writing=next.catch(e=>notify(e.message))
  return next
}
function pin(id){return mutate(async()=>{const i=find(id);if(i)await commit({...i,pin:!i.pin})})}
function broadcast(next){
  if(!online())return
  if(!next)conn.send({op:'reset'})
  for(const {blob,...meta} of next?[next]:items)conn.send({op:'item',meta})
}
async function commit(next){
  checkSpace(items,next)
  await db('put',next)
  items=[next,...items.filter(a=>a.id!==next.id)]
  draw();broadcast(next)
}
function save(data,source='Desktop'){
  return mutate(async()=>{
    const prev=data.id&&find(data.id)
    if(data.id&&(!data.capture||prev?.kind!=='capture'))throw Error('Capture no longer available.')
    if(data.capture){
      if(data.id && projects.has(data.id) && request?.id!==data.id)throw Error('Start linked retakes on your computer.')
      if(data.blob.size>16000000)throw Error('Capture too large.')
      const h=new Uint8Array(await data.blob.slice(0,3).arrayBuffer())
      if(h[0]!==255||h[1]!==216||h[2]!==255)throw Error('Invalid JPEG.')
      const pic=await createImageBitmap(data.blob);pic.close()
    }
    const next=item(data,source,prev)
    await commit(next)
    if(!prev&&next.kind==='capture'&&folder?.active()){
      const session=folder
      try{
        const project=await session.add(next)
        if(session===folder)projects.set(next.id,project)
      }catch{
        stopFolder()
        dialog('Folder session stopped','<p>The new capture is in the tray. NEXSYNC could not create a new file. Check folder permissions and available space.</p>')
      }
    }
    if(prev){
      previous.clear();previous.set(prev.id,prev)
      if($('modal').open&&$('dialogTitle').textContent===prev.name)close()
      await syncProject(next)
    }
    if(data.capture&&request&&request.id===(data.id||''))cancelRequest()
    notify(prev?'Capture updated · v'+next.version:'Added to tray')
  })
}
async function share(data){
  canSend()
  filter='All';$('search').value=''
  if(host)return save(data)
  const token=random()
  pending.set(token,true)
  try{
    if(data.text){
      if(!conn.send({op:'text',token,text:data.text}))throw Error('Reconnect to send.')
    }else await wire.send({token,name:data.name,capture:!!data.capture,id:data.id||''},data.blob)
  }catch(e){pending.delete(token);throw e}
  notify('Sent · waiting for computer')
}
function compose(link){
  canSend()
  dialog(link?'Share a link':'Share text',(link?'<input id="entry" name="link" type="url" placeholder="https://example.com" maxlength="4000">':'<textarea rows="6" id="entry" placeholder="Type or paste a note…" maxlength="4000"></textarea>')+'<div class="controls">'+btn('send','Add to tray','primary')+'</div>',{async send(){
    const text=$('entry').value
    if(!text.trim()||link&&!isURL(text.trim()))throw Error(link?'Enter an http:// or https:// link.':'Enter some text.')
    close();await share({text})
  }})
  $('entry').focus()
  $('entry').onkeydown=e=>{if(e.key==='Enter'&&(link||e.metaKey||e.ctrlKey))$('body').querySelector('button').click()}
}
$('note').onclick=run(()=>compose(false))
$('link').onclick=run(()=>compose(true))
async function addFiles(files){
  for(const f of Array.from(files)){
    if(f.size>limit){notify('Skipped '+f.name+' · over 100 MB');continue}
    await share({name:f.name,blob:f})
  }
}
$('add').onclick=$('drop').onclick=run(()=>{canSend();$('files').click()})
$('files').onchange=run(e=>{const fs=Array.from(e.target.files);e.target.value='';return addFiles(fs)})
window.ondragover=e=>{e.preventDefault();document.body.classList.add('dragging')}
window.ondragleave=e=>{if(!e.relatedTarget)document.body.classList.remove('dragging')}
window.ondrop=run(e=>{e.preventDefault();document.body.classList.remove('dragging');if(!$('modal').open)return addFiles(e.dataTransfer.files)})
window.onpaste=run(e=>{
  if($('modal').open||e.target.closest('input,textarea,[contenteditable]'))return
  toolsUI.open('home')
  if(e.clipboardData.files.length)return addFiles(e.clipboardData.files)
  const text=e.clipboardData.getData('text/plain')
  if(text){compose(isURL(text));$('entry').value=text.slice(0,4000);if(text.length>4000)notify('Only the first 4,000 characters were pasted.')}
})

async function linkProject(i){
  if(!window.showSaveFilePicker)throw Error('Open the desktop workspace in Chrome to link a JPEG.')
  const handle=await window.showSaveFilePicker({id:'nexa-project',suggestedName:i.name,types:[{description:'JPEG image',accept:{'image/jpeg':['.jpg','.jpeg']}}],excludeAcceptAllOption:true})
  if(find(i.id)!==i)throw Error('Reopen the latest capture.')
  const project=await linkJPEG(handle,i.blob)
  if(find(i.id)!==i)throw Error('Capture changed while saving. Link again.')
  projects.set(i.id,project)
}
async function syncProject(i){
  const p=projects.get(i.id);if(!p)return
  if(p.session&&!p.session.active()){stopFolder();return}
  try{
    await replaceJPEG(p,i.blob)
  }catch{
    projects.delete(i.id)
    dialog('Project link paused','<p>The capture is in the tray, but the project file changed or is unavailable. Link a new JPEG to continue.</p>')
  }
}
function showRequest(){
  $('request').hidden=!request
  if(!request){$('request').replaceChildren();return}
  $('request').className='row'
  $('request').innerHTML=icon('Camera')+'<strong>'+(host?'Waiting for phone':'Computer requests a photo')+'</strong><div class="spacer"></div>'+
    (!host?btn('take',request.id?'Retake':'Take photo','primary'):'')+btn('cancel','Cancel')
}
function cancelRequest(){request=null;showRequest();conn.send({op:'cancel'})}
$('request').onclick=run(e=>{
  const a=e.target.closest('button')?.dataset.action
  if(a==='cancel')cancelRequest()
  if(a==='take')capturePhoto(request.id)
})
function capturePhoto(id=''){
  toolsUI.open('home')
  if(!online()){
    if(!host)return notify('Reconnect first.')
    $('pair').scrollIntoView({behavior:'smooth',block:'center'})
    return notify('Pair your phone to start a live capture.')
  }
  if(host){
    request={id};showRequest();conn.send({op:'request',id})
  }else{shot=id;if(!cfg.check)$('photo').click()}
}
$('camera').onclick=()=>capturePhoto()
$('photo').onchange=run(async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return
  const id=shot
  const bitmap=await createImageBitmap(f)
  const canvas=document.createElement('canvas'),scale=Math.min(1,3072/Math.max(bitmap.width,bitmap.height))
  canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale))
  canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close()
  const blob=await new Promise(r=>canvas.toBlob(r,'image/jpeg',.91))
  if(!blob)throw Error('Cannot read this photo.')
  const url=URL.createObjectURL(blob)
  dialog(id?'Replace capture?':'Use this photo?','<img src="'+url+'" alt="Camera preview"><p>'+size(blob.size)+' · JPEG · '+canvas.width+' × '+canvas.height+'</p><div class="controls">'+btn('send',id?'Replace':'Send to computer','primary')+btn('again','Take again')+'</div>',{
    async send(){close();await share({capture:true,id,blob})},again(){close();capturePhoto(id)}
  })
  dialogURL=url
})
function accept(token,data){
  save(data,'Phone').then(()=>conn.send({op:'ack',token}),error=>conn.send({op:'fail',token,reason:error.message}))
}
function receive(m){
  if(m instanceof ArrayBuffer||['begin','end'].includes(m.op)){
    const result=wire.receive(m);if(!result)return
    const {meta,blob}=result
    if(host){
      if(meta.id&&!meta.capture)throw Error('Unexpected replacement')
      if(meta.id&&(!request||request.id!==meta.id)){
        const i=find(meta.id)
        if(!i||i.kind!=='capture'){conn.send({op:'fail',token:meta.token,reason:'Unknown capture'});return}
        if(projects.has(i.id)){
          conn.send({op:'fail',token:meta.token,reason:'Start linked retakes on your computer.'});return
        }
      }
      accept(meta.token,{blob,name:meta.name,id:meta.id,capture:!!meta.capture})
    }else{
      const i=pulls.get(meta.token)
      if(i){
        pulls.delete(meta.token)
        if(i.size!==blob.size)return notify('File changed. Request it again.')
        if(cfg.check){
          const el=document.createElement('output');el.id='test-download'
          blob.text().then(v=>{el.textContent=v;document.body.append(el)})
        }else download(blob,i.name)
        notify('Download ready')
      }
    }
    return
  }
  if(toolsUI.receive(m))return
  if(m.op==='cancel'){request=null;showRequest();return}
  if(host){
    if(m.op==='text'&&typeof m.text==='string')accept(m.token,{text:m.text})
    if(m.op==='pin')pin(m.id).catch(()=>{})
    if(m.op==='pull'){
      const i=find(m.id)
      if(i?.blob)wire.send({token:m.token},i.blob).catch(e=>notify(e.message))
      else conn.send({op:'fail',token:m.token,reason:'File unavailable'})
    }
  }else{
    if(m.op==='reset'){items=[];close();draw()}
    if(m.op==='item'){
      const i=m.meta
      if(!/^[a-f0-9]{40}$/.test(i.id)||typeof i.name!=='string'||!['file','link','note','capture'].includes(i.kind))throw Error('Invalid item')
      items=[i,...items.filter(a=>a.id!==i.id)];draw()
    }
    if(m.op==='request'){toolsUI.open('home');request={id:m.id};showRequest();$('request').scrollIntoView({block:'center'})}
    if(m.op==='ack'||m.op==='fail'){
      pending.delete(m.token);pulls.delete(m.token)
      notify(m.op==='ack'?'Saved on computer':m.reason)
    }
  }
}
async function start(){
  cfg=window.nexsyncDemo?.cfg || (window.NexsyncDevice?{host:false,native:true}:await (await fetch('/config')).json())
  host=cfg.host&&location.pathname!=='/phone'
  
  if(!host&&!cfg.native&&!cfg.demo)window.addEventListener('hashchange',()=>{
    // A QR scan can reuse the existing phone tab and change only its fragment.
    if(/^#[0-9a-f]{40}$/.test(location.hash))location.reload()
  })
  if(host){
    if(navigator.locks&&!cfg.demo){
      const locked=await new Promise((ready,reject)=>{
        navigator.locks.request('nexsync-workspace',{ifAvailable:true},lock=>{
          ready(!!lock)
          if(lock)return new Promise(done=>window.addEventListener('pagehide',done,{once:true}))
        }).catch(reject)
      })
      if(!locked){
        $('state').textContent='Already open'
        $('pair').innerHTML='<h2>Workspace already open</h2><p>Use the first NEXSYNC tab. If it was closed, reload this one.</p>'
        for(const b of document.querySelectorAll('button,input'))b.disabled=true
        return
      }
    }
    db=cfg.demo?async method=>method==='getAll'?[]:undefined:await openDB(cfg.check);items=await db('getAll')
    $('device').innerHTML=icon('Laptop')+(cfg.demo||/Mac/.test(navigator.platform||'')?'This Mac':'Desktop')
  }else{
    document.body.classList.add('phone')
    $('device').innerHTML=icon('Smartphone')+'Phone'
    $('dropTitle').textContent='Choose files or photos'
    $('hint').textContent='Share with your computer'
    $('camLabel').textContent='Camera'
  }
  draw()
  assist=assistPanel({host,cfg,items:()=>items,share,copy,notify,run,esc,icon})
  toolsUI=studio({assist,host,cfg,icon,btn,esc,dialog,close,notify,share,items:()=>items,online,run,copy,download,compose,settings,link:()=>conn})
  const Transport=window.nexsyncDemo?.Transport||Connection
  conn=new Transport(cfg,{
    status:showStatus,receive,
    up(){toolsUI.up();if(host)broadcast()},
    down(forgotten){
      stopFolder();toolsUI.down()
      if(pending.size||pulls.size||wire?.rx)notify('Transfer interrupted. Reconnect and try again.')
      pending.clear();pulls.clear()
      if(wire)wire.rx=null
      if(!host){items=[];draw();close()}
      else if(forgotten)projects.clear()
      request=null;showRequest();$('progress').hidden=true
    }
  })
  wire=new Stream(conn,progress)
}
start().catch(e=>{console.error(e);$('pair').textContent='Could not start NEXSYNC. Allow local site storage, restart the computer app and reload.'})
