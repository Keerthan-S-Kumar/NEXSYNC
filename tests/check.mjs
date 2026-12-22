// Run via --check. This page is served only on a dedicated loopback instance.
const mac=document.querySelector('#mac'),phone=document.querySelector('#phone')
const q=(w,sel)=>w.contentDocument?.querySelector(sel)
const text=(w,sel)=>q(w,sel)?.textContent||''
const status=document.querySelector('#result')
const step=s=>{status.textContent=s+'…'}
const pass=s=>{const li=document.createElement('li');li.textContent='✓ '+s;document.querySelector('ol').append(li)}
async function until(fn,ms=12000){
  const end=Date.now()+ms
  while(Date.now()<end){if(fn())return;await new Promise(r=>setTimeout(r,80))}
  throw Error('Timed out. Mac: '+text(mac,'#state')+' / Phone: '+text(phone,'#state'))
}
function click(w,s){
  const el=q(w,s);if(!el)throw Error('Missing control '+s)
  el.click()
}
function file(w,sel,bytes,name,type){
  const dt=new DataTransfer();dt.items.add(new File([bytes],name,{type}))
  const input=q(w,sel);input.files=dt.files;input.dispatchEvent(new Event('change'))
}
async function camera(color,n){
  click(mac,n===1?'#camera':'[data-action="retake"]')
  const label=n===1?'Take photo':'Retake'
  await until(()=>text(phone,'#request [data-action=take]')===label&&!q(phone,'#request').hidden)
  click(phone,'#request [data-action=take]')
  const c=document.createElement('canvas');c.width=80;c.height=56
  const ctx=c.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,c.width,c.height)
  const png=await new Promise(r=>c.toBlob(r))
  file(phone,'#photo',png,'sample.png','image/png')
  await until(()=>q(phone,'dialog[open] [data-action=send]'))
  click(phone,'[data-action=send]')
  await until(()=>text(mac,'#items').includes('v'+n)&&q(mac,'#request').hidden)
}
async function main(){
  if(!(await (await fetch('/config')).json()).check)throw Error('Start the self-test first.')
  localStorage.removeItem('test-nexa-device-v1M');localStorage.removeItem('test-nexa-device-v1P')
  await new Promise((ok,fail)=>{const r=indexedDB.deleteDatabase('nexsync-self-test');r.onsuccess=ok;r.onerror=fail;r.onblocked=()=>fail(Error('Close the other check tab.'))})
  step('Creating test pair')
  mac.src='/'
  await until(()=>q(mac,'#testphone'))
  phone.src=q(mac,'#testphone').href
  await until(()=>q(mac,'[data-action=approve]')&&q(phone,'.paircode'))
  if(text(mac,'.paircode')!==text(phone,'.paircode'))throw Error('Pairing digits differ')
  pass('Pairing codes match')
  step('Connecting the paired workspace')
  click(mac,'[data-action=approve]')
  const connected=()=>[mac,phone].every(w=>text(w,'#state')==='Connected')
  await until(connected,20000)
  pass('Connected both browser views')
  step('Checking phone to Mac notes')
  click(phone,'#note');q(phone,'#entry').value='NEXSYNC · test note';click(phone,'[data-action=send]')
  await until(()=>text(mac,'#items').includes('test note')&&text(phone,'#items').includes('test note'))
  click(mac,'[data-action=pin]')
  await until(()=>q(phone,'[aria-label=Unpin]'))
  pass('Note saved and pin synchronized')
  step('Checking Mac to phone file bytes')
  const payload='NEXSYNC test bytes '.repeat(7000)
  file(mac,'#files',payload,'example.txt','text/plain')
  await until(()=>q(phone,'[data-action=download]'))
  click(phone,'[data-action=download]')
  await until(()=>text(phone,'#test-download')===payload)
  q(phone,'#test-download').remove()
  pass('File contents match after transfer')
  step('Checking camera requests and retakes')
  await camera('#ff6930',1)
  const key=q(mac,'.tile.capture').closest('article').dataset.id
  click(mac,'.tile.capture')
  await camera('#325ac2',2)
  if(q(mac,'.tile.capture').closest('article').dataset.id!==key||text(mac,'#count')!=='3')throw Error('Retake created a duplicate')
  click(mac,'.tile.capture');click(mac,'dialog[open] [data-action=undo]')
  await until(()=>text(phone,'#items').includes('v3'))
  pass('Synthetic photo, in-place retake and undo')
  step('Checking the phone clicker')
  click(mac,'[data-tab=remote]')
  click(mac,'[data-action=allow-deck]')
  await until(()=>q(phone,'#remote [data-action=next]'))
  click(phone,'#remote [data-action=next]')
  click(phone,'#remote [data-action=stop]')
  await until(()=>q(mac,'[data-action=allow-deck]'))
  click(mac,'[data-tab=home]');click(phone,'[data-tab=home]')
  pass('Mac authorized and phone dismissed the slideshow')
  step('Checking automatic reconnect and persistence')
  mac.contentWindow.location.reload()
  await until(()=>!connected())
  await until(()=>connected()&&text(phone,'#count')==='3',30000)
  pass('Reloaded tray persisted and phone reconnected')
  step('Checking the Assist workflow')
  click(phone,'[data-tab=intelligence]')
  q(phone,'#aiText').value='A trie stores prefixes. Review prefix search by Friday.'
  q(phone,'#aiMode').value='tasks'
  click(phone,'#aiRun')
  await until(()=>q(phone,'#aiOutput').value.includes('Friday'))
  q(phone,'#aiOutput').value+=' Bring the notebook.'
  click(phone,'#aiSave')
  await until(()=>text(mac,'#items').includes('Bring the notebook'))
  click(mac,'#items article:first-of-type .preview')
  // Pinned items can precede this draft. Open it by matching its actual text.
  if(!text(mac,'#body').includes('Bring the notebook')){
    click(mac,'#close')
    Array.from(mac.contentDocument.querySelectorAll('#items .preview')).find(el=>el.textContent.includes('Bring the notebook')).click()
  }
  click(mac,'[data-action=ai]')
  await until(()=>q(mac,'#aiText').value.includes('Bring the notebook'))
  q(mac,'#aiMode').value='cards';click(mac,'#aiRun')
  await until(()=>q(mac,'#aiOutput').value.includes('Answer:'))
  pass('Edited Assist checklist shared across devices and reopened as study cards')
  step('Checking phone-initiated unpairing')
  click(phone,'#settings');click(phone,'dialog [data-action=forget]');click(phone,'dialog [data-action=go]')
  await until(()=>text(mac,'#state')==='Not paired'&&text(phone,'#state')==='Not paired')
  step('Re-pairing the same phone tab after revocation')
  await until(()=>q(mac,'#testphone'))
  phone.src=q(mac,'#testphone').href
  await until(()=>q(mac,'[data-action=approve]')&&q(phone,'.paircode'))
  click(mac,'[data-action=approve]')
  await until(connected,20000)
  step('Checking Mac-initiated unpairing')
  click(mac,'#settings');click(mac,'dialog [data-action=forget]');click(mac,'dialog [data-action=go]')
  await until(()=>text(mac,'#state')==='Not paired'&&text(phone,'#state')==='Not paired')
  pass('Phone and Mac each revoked pairing and restored the unpaired state')
  status.className='done';status.textContent='Local checks passed. Close this tab, stop Check.command with Control-C and start NEXSYNC for the Galaxy test.'
}
main().catch(e=>{status.textContent='Stopped while '+status.textContent+' '+e.message+'. Close duplicate tabs, reload and try again.'})
