import {choices} from './handoff.mjs'
const el=id=>document.getElementById(id)
async function deliver(text){
  const candidates=await chrome.tabs.query({url:'http://127.0.0.1/*'})
  const tab=candidates.find(t=>t.url==='http://127.0.0.1:42420/')
  if(!tab)throw Error('Open the Mac tray on port 42420 in this Chrome profile, then try again.')
  const [{result}]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:(value)=>{
    if(location.href!=='http://127.0.0.1:42420/'||document.title!=='NEXSYNC'||!document.querySelector('#sections button'))return false
    window.postMessage({kind:'nexsync-handoff',text:value},location.origin)
    return true
  },args:[text]})
  if(!result)throw Error('The NEXSYNC tab is still starting. Try again.')
  await chrome.tabs.update(tab.id,{active:true})
  await chrome.windows.update(tab.windowId,{focused:true})
  window.close()
}
async function init(){
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true})
  if(!tab?.url||!/^https?:/.test(tab.url))throw Error('Open a web page first.')
  el('source').textContent=tab.title.slice(0,110)
  let data={url:tab.url}
  try{
    const [{result}]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>{
      const selected=String(window.getSelection()).slice(0,4000)
      const first=Array.from(document.querySelectorAll('article p,main p,h2,p')).find(p=>{
        const rect=p.getBoundingClientRect()
        return rect.top>=0&&rect.top<innerHeight&&rect.width>0&&p.textContent.trim().length>30
      })
      return {selected,anchor:selected||first?.textContent||'',seconds:document.querySelector('video')?.currentTime||0}
    }})
    data={...data,...result}
  }catch{}
  for(const [title,value] of choices(data)){
    const b=document.createElement('button');b.textContent=title+'  ↗'
    b.onclick=()=>deliver(value).catch(e=>el('result').textContent=e.message)
    el('actions').append(b)
  }
}
init().catch(e=>el('source').textContent=e.message)
