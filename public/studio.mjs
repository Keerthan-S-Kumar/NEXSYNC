import {targets,validAction,Frames,cleanAlert,formatTime} from './features.mjs'
import {pdf,pageFrom} from './paper.mjs'

// UI shared by the computer workspace, the packaged phone app and the browser companion.
export function studio(api){
  const {host,cfg,icon,btn,esc,dialog,close,notify,share,items,online,run,copy,download}=api
  const native=window.NexsyncDevice, $=id=>document.getElementById(id)
  const send=m=>api.link()?.send(m)
  const get=(s)=>document.querySelector(s)
  let panel='home',target=null,expires=0,alertLog=[],mirrorURL,allowAlerts=false,boardURL
  let connectedNative=false,deck=[],slide=0,lastPing=0
  const frames=new Frames()
  const pages=[]
  const tabs=[['home','Layers','Tray'],['create','PenTool','Create'],['intelligence','WandSparkles','Assist'],['remote','Presentation','Remote'],['devices','Smartphone','Device']]
  $('sections').innerHTML=tabs.map(([id,k,t])=>'<button data-tab="'+id+'">'+icon(k)+'<span>'+t+'</span></button>').join('')
  function open(id){
    panel=id
    for(const [key] of tabs){
      $(key).hidden=key!==panel
      get('[data-tab="'+key+'"]').setAttribute('aria-pressed',key===panel)
    }
    if(panel==='intelligence')api.assist.refresh()
    if(panel==='devices')renderDevice()
    if(panel==='remote')renderRemote()
    if(panel==='create')renderPages()
    window.scrollTo(0,0)
  }
  $('sections').onclick=e=>{const id=e.target.closest('button')?.dataset.tab;if(id)open(id)}
  const guide=(h,s)=>'<div class="pageTitle"><h1>'+h+'</h1><p>'+s+'</p></div>'
  const tile=(k,h,s,c)=>'<section class="module"><div class="tileIcon">'+icon(k)+'</div><h2>'+h+'</h2><p>'+s+'</p>'+c+'</section>'
  const controls=s=>'<div class="controls row">'+s+'</div>'
  function ensure(){if(!online())throw Error('Connect both devices in the Tray tab first.')}
  const nativeHelp='Open the NEXSYNC Android app and pair using its built-in scanner. The phone browser handles files, the camera and remote controls. Screen sharing and notification access require the app.'
  const actions=($el,map)=>{$el.onclick=run(async e=>{
    const b=e.target.closest('button[data-action]')
    if(!b||!Object.hasOwn(map,b.dataset.action))return
    await map[b.dataset.action](b)
  })}
  const addPage=async input=>{
    const files=Array.from(input.files);input.value=''
    for(const f of files){
      if(pages.length>=20){notify('Maximum 20 pages');break}
      if(f.size>25*1024*1024){notify('A page larger than 25 MB was skipped');continue}
      const page=await pageFrom(f)
      const file=new Blob([page.bytes],{type:'image/jpeg'})
      pages.push({file,turn:0,ink:false,page,url:URL.createObjectURL(file)})
      renderPages()
    }
  }
  function clearPages(){
    for(const p of pages)URL.revokeObjectURL(p.url)
    pages.length=0;renderPages()
  }
  async function edit(p,turn,ink){
    const next=await pageFrom(p.file,turn,ink)
    URL.revokeObjectURL(p.url)
    Object.assign(p,{page:next,turn,ink,url:URL.createObjectURL(new Blob([next.bytes],{type:'image/jpeg'}))})
    renderPages()
  }
  function renderPages(){
    $('pages').innerHTML=pages.map((p,i)=>'<div class="pageRow row" data-index="'+i+'"><img src="'+p.url+'" alt="Page '+(i+1)+'"><strong>'+(i+1)+'</strong><div class="spacer"></div>'+
      [['up','ArrowUp','Move up'],['rotate','RotateCw','Rotate'],['ink','WandSparkles','Toggle contrast'],['remove','X','Remove']].map(([a,k,l])=>'<button data-action="'+a+'" class="icon '+(p.ink&&a==='ink'?'accent':'')+'" title="'+l+'" aria-label="'+l+'">'+icon(k)+'</button>').join('')+'</div>').join('')
    $('makepdf').hidden=!pages.length
    $('pdfcount').textContent=pages.length+' / 20'
  }
  $('create').innerHTML=guide('Create','Turn a few photos into one PDF or sketch an idea to share.')+
    '<div class="modules"><section class="module"><div class="row"><div class="tileIcon">'+icon('FilePlus2')+'</div><div class="spacer"></div><span id="pdfcount"></span></div><h2>Scan to PDF</h2><p>Add pages, adjust contrast and arrange them in reading order.</p>'+
    controls(btn('addpage',icon('Images')+' Photos')+(!host?btn('snap',icon('Camera')+' Camera'):''))+
    '<div id="pages"></div><div id="makepdf" hidden><input id="pdfname" maxlength="70" aria-label="PDF filename" placeholder="Lecture notes.pdf">'+controls(btn('pdf','Add PDF to tray','primary')+btn('savepdf','Save')+btn('clear','Clear'))+'</div></section>'+
    '<section class="module"><div class="tileIcon">'+icon('PenTool')+'</div><h2>Sketch</h2><p>Draw with a finger, mouse or stylus. Send a PNG with a white background.</p>'+
    '<div class="row inkbar">'+['#252630','#f15326','#2564d9','#11866a','#fff'].map((color,i)=>'<button aria-label="'+['Black','Orange','Blue','Green','Eraser'][i]+'" data-color="'+color+'" style="background:'+color+'" aria-pressed="'+(!i)+'">'+(i===4?icon('Eraser'):'')+'</button>').join('')+'<div class="spacer"></div>'+btn('undo',icon('Undo2')+' Undo','plain')+'</div>'+
    '<canvas id="paper" width="1440" height="1024"></canvas>'+controls(btn('sketch','Share sketch','primary')+btn('reset','Clear'))+'</section></div>'
  $('addpages').onchange=run(e=>addPage(e.target));$('snappage').onchange=run(e=>addPage(e.target))
  const paper=$('paper'),ctx=paper.getContext('2d')
  let strokes=[],stroke=null,color='#252630'
  const point=e=>{const r=paper.getBoundingClientRect();return [(e.clientX-r.left)*paper.width/r.width,(e.clientY-r.top)*paper.height/r.height]}
  function drawStroke(s,from=0){
    ctx.strokeStyle=s.color;ctx.lineCap='round';ctx.lineJoin='round';ctx.lineWidth=s.color==='#fff'?52:6
    ctx.beginPath();ctx.moveTo(...s.points[from])
    if(s.points.length===1)ctx.lineTo(s.points[0][0]+.1,s.points[0][1])
    for(let i=from+1;i<s.points.length;i++)ctx.lineTo(...s.points[i])
    ctx.stroke()
  }
  function redraw(){ctx.fillStyle='white';ctx.fillRect(0,0,paper.width,paper.height);strokes.forEach(s=>drawStroke(s))}
  redraw()
  paper.onpointerdown=e=>{
    if(!e.isPrimary)return
    paper.setPointerCapture(e.pointerId);stroke={color,points:[point(e)]};strokes.push(stroke);drawStroke(stroke)
  }
  paper.onpointermove=e=>{if(e.isPrimary&&stroke){stroke.points.push(point(e));drawStroke(stroke,stroke.points.length-2)}}
  paper.onlostpointercapture=()=>stroke=null
  get('.inkbar').onclick=e=>{
    const selected=e.target.closest('[data-color]');if(!selected)return
    color=selected.dataset.color
    for(const b of document.querySelectorAll('[data-color]'))b.setAttribute('aria-pressed',selected===b)
  }
  const pageAt=b=>+b.closest('.pageRow').dataset.index
  const filename=()=>(($('pdfname').value.trim()||'Lecture notes').replace(/\.pdf$/i,'').replace(/[^\p{L}\p{N} _-]/gu,'_')+'.pdf')
  actions($('create'),{
    addpage:()=>$('addpages').click(),snap:()=>$('snappage').click(),
    up:b=>{const i=pageAt(b);if(i)pages.splice(i-1,0,...pages.splice(i,1));renderPages()},
    rotate:b=>{const p=pages[pageAt(b)];return edit(p,(p.turn+1)%4,p.ink)},
    ink:b=>{const p=pages[pageAt(b)];return edit(p,p.turn,!p.ink)},
    remove:b=>{URL.revokeObjectURL(pages.splice(pageAt(b),1)[0].url);renderPages()},
    clear:clearPages,
    pdf:async()=>{await share({blob:pdf(pages.map(p=>p.page)),name:filename()});open('home')},
    savepdf:()=>download(pdf(pages.map(p=>p.page)),filename()),
    undo:()=>{strokes.pop();redraw()},reset:()=>{strokes=[];redraw()},
    sketch:async()=>{
      if(!strokes.length)throw Error('Draw something first.')
      const blob=await new Promise(r=>paper.toBlob(r))
      await share({blob,name:'Sketch-'+Date.now()+'.png'});open('home')
    }
  })

  // The desktop chooses and authorizes one target. Received messages cannot grant control.
  async function osAction(action,key,mode=target){
    const r=await fetch('/assist',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({guard:cfg.guard,action,mode,key})})
    const result=await r.json()
    if(!r.ok)throw Error(result.error||'Mac remote unavailable')
    return result
  }
  const modes=()=>Object.keys(targets).filter(k=>cfg.guard||k==='deck')
  function renderRemote(){
    const active=target&&expires>Date.now()
    const head=guide('Remote',host?'Choose what the phone can control. Access ends after ten minutes.':'Use your phone to control the target selected on the computer.')
    if(!online()){$('remote').innerHTML=head+tile('Unplug','Connect your devices','Pair in the shared tray before starting a session.',btn('home','Open tray'));return}
    if(!active){
      $('remote').innerHTML=head+(host?'<div class="modules choices">'+modes().map(k=>tile(k==='deck'?'Images':k==='sound'?'VolumeX':k==='code'?'CodeXml':'Presentation',targets[k][0],
        k==='deck'?'Present tray images, oldest first. Use the phone as a clicker.':k==='sound'?'Allow volume steps and mute on your computer.':'Keep this app in front for '+targets[k].slice(1).join(' / ').toLowerCase()+'.',
        btn('allow-'+k,'Allow for 10 min '+icon('ArrowRight')))).join('')+'</div>':
        tile('Laptop','Waiting for the computer','On the computer, open Remote and select a target.',''))
      return
    }
    $('remote').innerHTML=head+'<section class="module activeRemote"><div class="row"><h2>'+targets[target][0]+'</h2><div class="spacer"></div><strong id="remaining">'+formatTime(expires-Date.now())+'</strong></div>'+
      (host?'<p>'+(target==='deck'?'Use the arrow keys or your phone.':'Keep the chosen app in front. Only the listed controls are enabled.')+'</p>':'')+
      (host&&target==='deck'?'<div id="screen"><img id="slidePic" alt="Current slide"><span id="slideNum"></span></div>':'')+
      (!host||target==='deck'?'<div class="keys">'+btn('back',icon('ChevronLeft')+targets[target][1])+btn('next',targets[target][2]+icon('ChevronRight'))+'</div>':'')+
      controls((!host&&target==='sound'?btn('mute','Toggle mute'):'')+(host&&target==='deck'?btn('full','Full screen'):'')+btn('stop','End session','danger'))+'</section>'
    if(host&&target==='deck')renderSlide()
  }
  function renderSlide(){
    if(!$('slidePic')||!deck[slide])return
    if(boardURL)URL.revokeObjectURL(boardURL)
    boardURL=URL.createObjectURL(deck[slide].blob);$('slidePic').src=boardURL
    $('slideNum').textContent=(slide+1)+' / '+deck.length
  }
  function stop(tell=true){
    if(target&&host&&target!=='deck')osAction('stop').catch(()=>{})
    if(document.fullscreenElement?.id==='screen')document.exitFullscreen().catch(()=>{})
    if(tell&&target)send({op:'endRemote'})
    target=null;deck=[];expires=0
    if(boardURL)URL.revokeObjectURL(boardURL)
    if(panel==='remote')renderRemote()
    $('endRemote').hidden=true
  }
  function change(key){
    if(!deck.length)return
    slide=(slide+(key==='next'?1:-1)+deck.length)%deck.length;renderSlide()
  }
  async function press(k){
    if(!target||Date.now()>=expires)return stop()
    const key=target==='sound'?({next:'louder',back:'quieter',mute:'mute'})[k]:k
    if(!validAction(target,key))return
    if(host&&target==='deck')return change(key)
    if(!host)send({op:'press',mode:target,key})
  }
  const handlers={home:()=>open('home'),stop:()=>stop(),back:()=>press('back'),next:()=>press('next'),mute:()=>press('mute'),full:()=>$('screen').requestFullscreen()}
  if(host)for(const k of modes())handlers['allow-'+k]=async()=>{
    ensure()
    if(k==='deck'){
      deck=items().filter(i=>/^image\/(png|jpeg|webp|gif)$/.test(i.blob?.type)).sort((a,b)=>a.at-b.at)
      if(!deck.length)throw Error('Add photos or a sketch to the tray first.')
      slide=0
    }else await osAction('allow',null,k)
    target=k;expires=Date.now()+600000;send({op:'granted',mode:k})
    $('endRemote').hidden=false;renderRemote()
  }
  actions($('remote'),handlers)
  $('endRemote').onclick=()=>stop()
  window.addEventListener('keydown',e=>{
    if(panel==='remote'&&target==='deck'&&!$('modal').open&&['ArrowRight','ArrowLeft'].includes(e.key))press(e.key==='ArrowRight'?'next':'back')
  })
  setInterval(()=>{
    if(!target)return
    if(Date.now()>=expires)return stop()
    if($('remaining'))$('remaining').textContent=formatTime(expires-Date.now())
  },1000)

  function showAlerts(){
    if(!$('alerts'))return
    $('alerts').innerHTML=alertLog.map(a=>'<div class="notice"><strong>'+esc(a.app)+'</strong><small>'+new Date(a.at).toLocaleTimeString()+'</small><p>'+esc(a.title)+'</p></div>').join('')||'<p>No notifications this session.</p>'
  }
  function renderDevice(){
    const connected=online()
    $('devices').innerHTML=guide('Device',connected?'Manage this connection and optional features.':'Pair from the Tray tab to connect your devices.')+
      '<div class="modules">'+tile(host?'Smartphone':'Laptop',connected?(host?connectedNative?'Android companion':'Phone browser':'Computer connected'):'Disconnected',
      connected?'The paired device has access to your whole tray.':'Use the same private Wi-Fi on both devices.',
      controls((connected?btn('manage','Manage')+btn('ping','Ping device'):btn('home','Open tray'))+(native&&!connected?btn('scan','Scan QR','primary'):'')))+
      tile('ClipboardPaste','Clipboard','Paste a snippet for review. To copy in the other direction, tap Copy on a tray item.',controls(btn('paste','Paste text')))+
      (host?tile('Bell','Notifications',connectedNative?'Receive selected app titles here. They clear on disconnect.':nativeHelp,
        (connectedNative?controls(btn('alerts',allowAlerts?'Pause alerts':'Allow alerts')+btn('erase','Clear')):'')+'<div id="alerts"></div>'):
        tile('Bell','Notifications',native?'Select which notification titles to send. Messages and previous notifications stay on the phone.':nativeHelp, native?controls(btn('choose','Choose apps')+btn('permission','Access settings')):''))+
      (host?tile('MonitorPlay','Screen preview',connectedNative?'Start sharing from Device on your phone. This view has no audio or remote input.':nativeHelp,
        '<div id="mirror" hidden><img id="mirrorPic" alt="Android screen"><div class="controls row">'+btn('bigger','Full screen')+btn('stopMirror','Stop viewing')+'</div></div>'):
        tile('MonitorPlay','Share screen',native?'Share a low-frame-rate preview with the computer. Stop from here or the Android notification.':nativeHelp,native?controls(btn('mirror','Start sharing')+btn('stopMirror','Stop')):''))+
      '</div>'
    showAlerts()
    if(mirrorURL&&$('mirror')){$('mirror').hidden=false;$('mirrorPic').src=mirrorURL}
  }
  function stopMirror(){
    if(mirrorURL)URL.revokeObjectURL(mirrorURL)
    mirrorURL=null;frames.reset();native?.stopMirror()
    if($('mirror')){$('mirror').hidden=true;$('mirrorPic').removeAttribute('src')}
    if(document.fullscreenElement?.id==='mirrorPic')document.exitFullscreen().catch(()=>{})
  }
  actions($('devices'),{
    home:()=>open('home'),manage:api.settings,scan:()=>native.scan(),
    ping:()=>{ensure();send({op:'ping'});notify('Ping sent')},
    paste:async()=>{
      let text=''
      try{text=native?native.paste():await navigator.clipboard.readText()}catch{}
      api.compose(false)
      if(text){$('entry').value=text.slice(0,4000);if(text.length>4000)notify('Showing the first 4,000 characters.')}
      else $('entry').placeholder='Paste a snippet here'
    },
    alerts:()=>{allowAlerts=!allowAlerts;send({op:'alerts',enabled:allowAlerts});renderDevice()},
    erase:()=>{alertLog=[];showAlerts()},choose:()=>native.chooseApps(),permission:()=>native.access(),
    mirror:()=>{ensure();native.mirror()},stopMirror:()=>{stopMirror();send({op:'stopMirror'})},
    bigger:()=>$('mirrorPic').requestFullscreen()
  })
  function receive(m){
    switch(m.op){
      case 'ping':
        if(Date.now()-lastPing>4000){
          lastPing=Date.now();native?.ping();notify('Your '+(host?'phone':'computer')+' is looking for you.');send({op:'pong'})
        }break
      case 'pong':notify('Device responded');break
      case 'companion':
        if(host){connectedNative=true;if(panel==='intelligence')api.assist.refresh()
    if(panel==='devices')renderDevice()}
        break
      case 'alerts':if(!host&&native)native.alerts(!!m.enabled);break
      case 'notice':if(host&&allowAlerts){
        const alert=cleanAlert(m)
        if(alert){alertLog.unshift(alert);alertLog=alertLog.slice(0,25);showAlerts();notify(alert.app+' · '+alert.title)}
      }break
      case 'stopMirror':stopMirror();break
      case 'frame':if(host&&connectedNative){
        const data=frames.receive(m)
        if(data){
          if(!mirrorURL){open('devices');notify('Screen preview started')}
          if(mirrorURL)URL.revokeObjectURL(mirrorURL)
          mirrorURL=URL.createObjectURL(new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:'image/jpeg'}))
          if($('mirror')){$('mirror').hidden=false;$('mirrorPic').src=mirrorURL}
        }
      }break
      case 'granted':
        if(!host&&typeof m.mode==='string'&&Object.hasOwn(targets,m.mode)){
          target=m.mode;expires=Date.now()+600000;open('remote')
        }break
      case 'endRemote':stop(false);break
      case 'press':
        if(host&&target===m.mode&&Date.now()<expires&&validAction(target,m.key)){
          if(target==='deck')change(m.key)
          else osAction('press',m.key).catch(e=>{notify(e.message);send({op:'blocked'})})
        }break
      case 'blocked':notify('Check the active Mac app and permissions.');break
      default:return false
    }
    return true
  }
  if(native){
    window.onDeviceEvent=(m)=>{
      if(m.kind==='message')notify(m.text)
      if(m.kind==='share'){open('home');notify('Choose Share pending item to review it.');$('importShare').hidden=false}
      if(!online())return
      if(m.kind==='notice'&&cleanAlert(m))send({op:'notice',title:m.title,app:m.app})
      if(m.kind==='ended')send({op:'stopMirror'})
      if(m.kind==='frame'&&api.link().dc.bufferedAmount<100000&&m.data.length<=288000){
        for(let off=0;off<m.data.length;off+=12000)send({op:'frame',i:off/12000,data:m.data.slice(off,off+12000),end:off+12000>=m.data.length})
      }
    }
    $('importShare').hidden=!native.hasShare()
    $('importShare').onclick=run(async()=>{
      ensure()
      const p=JSON.parse(native.shared())
      if(p.text){
        api.compose(false);$('entry').value=p.text.slice(0,4000)
      }else if(p.name){
        dialog('Send to computer?','<p>'+esc(p.name)+'</p>'+controls(btn('yes','Add to tray','primary')),{
          async yes(){
            const r=await fetch('/incoming')
            if(!r.ok)throw Error('Re-share the file from the original app.')
            const blob=await r.blob();if(blob.size>100*1024*1024)throw Error('Maximum 100 MB.')
            await share({name:p.name,blob});native.clearShare();$('importShare').hidden=true;close()
          }
        });return
      }
      native.clearShare();$('importShare').hidden=true
    })
  }
  if(host&&!cfg.check&&!cfg.demo){
    window.addEventListener('message',e=>{
      if(e.source!==window||e.origin!==location.origin||e.data?.kind!=='nexsync-handoff')return
      const {text}=e.data
      if(typeof text!=='string'||text.length>4000||!text.trim())return
      open('home');api.compose(false);$('entry').value=text
    })
  }
  open('home')
  return {open,receive,up(){
    if(native){native.connected(true);send({op:'companion'})}
    if(panel==='intelligence')api.assist.refresh()
    if(panel==='devices')renderDevice()
    if(panel==='remote')renderRemote()
  },down(){
    native?.connected(false);stop(false);stopMirror();allowAlerts=false;connectedNative=false;alertLog=[]
    open('home')
    if($('alerts'))$('alerts').replaceChildren()
    if(!host)clearPages()
  }}
}
