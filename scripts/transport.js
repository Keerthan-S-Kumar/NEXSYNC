'use strict'
window.addEventListener('change',e=>{
  if(e.target.matches?.('select[data-appearance]'))parent.postMessage({type:'nexsync-choice',mode:e.target.value},'*')
})
window.addEventListener('message',e=>{
  if(e.source===parent&&e.data?.type==='nexsync-appearance')window.NexsyncAppearance.set(e.data.mode,false)
})
window.nexsyncDemo={
  cfg:{demo:true,host:window.name==='mac'},
  Transport:class{
    constructor(cfg,ui){
      this.state='connecting'
      window.addEventListener('message',e=>{
        if(e.source!==parent||e.data!=='connect'||this.dc||!e.ports[0])return
        const port=e.ports[0]
        this.dc={readyState:'open',bufferedAmount:0,send:value=>{
          port.postMessage(ArrayBuffer.isView(value)?value.slice().buffer:value)
        }}
        port.onmessage=e=>ui.receive(typeof e.data==='string'?JSON.parse(e.data):e.data)
        this.state='online'
        ui.status({state:'online',known:true})
        ui.up()
      })
      parent.postMessage('nexsync-ready','*')
    }
    send(value){
      if(!this.dc)return false
      this.dc.send(JSON.stringify(value));return true
    }
  }
}
