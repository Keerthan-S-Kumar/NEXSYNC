import {LocalChannel,lanPrefix,isLan} from './lan.mjs'
import {sign} from './hmac.mjs'
export const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(20)),n=>n.toString(16).padStart(2,'0')).join('')
const wait=n=>new Promise(r=>setTimeout(r,n))
const post=async(path,data={})=>{
  if(typeof window!=='undefined'&&window.NexsyncDevice){
    const result=JSON.parse(window.NexsyncDevice.signal(path,JSON.stringify(data)))
    if(result.status!==200)throw Error(String(result.status))
    return JSON.parse(result.body)
  }
  const res=await fetch('/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(5500)})
  if(!res.ok)throw Error(String(res.status))
  return res.json()
}
async function describe(pc){
  const gathered=new Promise(resolve=>pc.onicegatheringstatechange=()=>{if(pc.iceGatheringState==='complete')resolve()})
  await pc.setLocalDescription()
  await Promise.race([gathered,wait(3200)])
  return pc.localDescription.sdp
}
const code=(key,nonce)=>String(parseInt(sign(key,'verify:'+nonce).slice(0,8),16)%1000000).padStart(6,'0')
const trusted='nexa-device-v1'
export class Connection{
  constructor(config,ui){
    this.cfg=config;this.ui=ui
    this.host=config.host && location.pathname!=='/phone'
    const fragment=config.native?window.NexsyncDevice.takeInvite():location.hash.slice(1)
    if(fragment&&!config.native)history.replaceState(null,'',location.pathname)
    const fresh=/^[0-9a-f]{40}$/.test(fragment) && !this.host
    this.storage=(config.check?'test-':'')+trusted+(this.host?'M':'P')
    this.known=!fresh && !!localStorage.getItem(this.storage)
    this.key=fresh?fragment:localStorage.getItem(this.storage)||(this.host?random():'')
    this.started=Date.now()
    this.epoch=0;this.clear=true
    this.run()
  }
  set(state,extra={}){
    this.state=state
    this.ui.status({state,known:this.known,qr:this.qr,...extra})
  }
  reset(forget=false,revocation=null){
    const epoch=++this.epoch
    const pc=this.pc, channel=this.dc
    this.pc=this.dc=this.pending=null
    pc?.close();channel?.close?.()
    this.ui.down(forget)
    if(forget){
      localStorage.removeItem(this.storage)
      this.known=false
      this.key=this.host?random():''
      this.qr=null
    }
    this.started=Date.now()
    this.clear=true
    if(revocation){
      this.set('revoking')
      revocation.catch(()=>{}).finally(()=>{if(epoch===this.epoch)this.run()})
    }else this.run()
  }
  forget(){
    if(this.dc instanceof LocalChannel&&this.dc.readyState==='open')return this.reset(true,this.dc.revoke())
    if(this.dc?.readyState==='open')this.dc.send(JSON.stringify({op:'forget'}))
    this.reset(true)
  }
  approve(){if(this.pending)this.pending.ok=true}
  async run(){
    const epoch=this.epoch
    if(!this.key)return this.set('scan')
    if(this.host && !this.cfg.ip)return this.set('network')
    if(!window.RTCPeerConnection)this.forceLocal=true
    this.set(this.known?'reconnecting':this.host?'waiting':'connecting')
    while(epoch===this.epoch && this.state!=='online'){
      if(this.host && !this.known && Date.now()-this.started>300000)return this.reset(true)
      try{
        if(this.host){
          const result=await post('host',{key:this.key,reset:this.clear,qr:!this.known&&!this.qr})
          if(epoch!==this.epoch)return
          this.clear=false
          if(result.qr)this.qr=result.qr
          const offer=result.pending
          if(!offer){
            this.pending=null
            this.set(this.known?'reconnecting':'waiting')
          }else if(sign(this.key,'offer:'+offer.nonce+':'+offer.sdp)===offer.mac){
            if(this.pending?.nonce!==offer.nonce)this.pending={nonce:offer.nonce,ok:this.known}
            if(this.pending.ok){
              this.set('connecting')
              await this.connect(epoch,offer)
              return
            }
            this.set('approve',{code:code(this.key,offer.nonce)})
          }
        }else{
          await this.connect(epoch)
          return
        }
      } catch(e){
        if(epoch!==this.epoch)return
        if(e.message==='403'){
          const failed=this.pc;this.pc=this.dc=null;failed?.close()
          if(!this.known)return this.set('scan')
          // The host can still have the previous ticket immediately after a reload.
          this.set('reconnecting')
          await wait(1800)
          continue
        }
        this.set(e.message==='409'?'busy':'offline')
        const old=this.pc
        this.pc=this.dc=null;old?.close()
        if(this.host)this.clear=true
        await wait(1900)
      }
      await wait(this.host && !this.pending?1150:450)
    }
  }
  async connect(epoch,offer){
    const pc=this.pc=window.RTCPeerConnection && !this.forceLocal && !isLan(offer?.sdp)
      ? new RTCPeerConnection({iceServers:[]}) : {close(){}}
    let usingLocal=false
    const current=()=>this.epoch===epoch && pc===this.pc
    const down=()=>{if(current()){
      if(!this.host && !usingLocal && this.state!=='online')this.forceLocal=true
      this.reset()
    }}
    const limit=setTimeout(()=>{if(current()&&this.state!=='online')down()},this.host?18000:99000)
    pc.onconnectionstatechange=()=>{
      if(pc.connectionState==='failed')down()
      if(pc.connectionState==='disconnected')setTimeout(()=>{if(pc.connectionState==='disconnected')down()},4500)
    }
    const channel=dc=>{
      this.dc=dc;dc.binaryType='arraybuffer'
      dc.onclose=down
      dc.onopen=()=>{
        if(!current())return
        clearTimeout(limit)
        if(this.host){
          const key=this.known?this.key:random()
          dc.send(JSON.stringify({op:'welcome',key}))
          this.ready(key)
        }
      }
      dc.onmessage=({data})=>{
        if(!current())return
        try{
          const m=typeof data==='string'?JSON.parse(data):data
          if(m.op==='forget')return this.reset(true)
          if(m.op==='welcome'&&!this.host&&this.state!=='online')return this.ready(m.key)
          if(this.state==='online')this.ui.receive(m)
        } catch {down()}
      }
    }
    const local=(nonce,offerSDP,answerSDP)=>{
      usingLocal=true
      const dc=new LocalChannel({key:this.key,nonce,offer:offerSDP,answer:answerSDP,host:this.host,post})
      channel(dc)
      this.transport='Encrypted local transfer'
      dc.start()
    }
    this.transport='WebRTC'
    if(this.host){
      if(isLan(offer.sdp)){
        const answer=lanPrefix+random()
        await post('host',{key:this.key,nonce:offer.nonce,answer})
        if(current())local(offer.nonce,offer.sdp,answer)
        return
      }
      pc.ondatachannel=e=>channel(e.channel)
      await pc.setRemoteDescription({type:'offer',sdp:offer.sdp})
      const answer=await describe(pc)
      if(current())await post('host',{key:this.key,nonce:offer.nonce,answer})
    }else{
      const {nonce}=await post('challenge')
      let sdp
      if(!pc.createDataChannel || this.forceLocal){
        sdp=lanPrefix+random()
      }else{
        const rtc=pc.createDataChannel('nexa',{ordered:true})
        sdp=await describe(pc)
        if(!/^a=candidate:/m.test(sdp) && sdp.includes('m=application')){
          this.forceLocal=true
          sdp=lanPrefix+random()
          pc.onconnectionstatechange=null
          pc.close()
        }else channel(rtc)
      }
      if(!current())return
      await post('offer',{nonce,sdp,mac:sign(this.key,'offer:'+nonce+':'+sdp)})
      if(!current())return
      this.set(this.known?'reconnecting':'confirm',{code:code(this.key,nonce)})
      while(current()){
        await wait(550)
        if(!current())return
        const {answer}=await post('answer',{nonce})
        if(!current())return
        if(!answer)continue
        if(answer.mac!==sign(this.key,'answer:'+nonce+':'+answer.sdp))throw Error('403')
        if(isLan(sdp)){
          local(nonce,sdp,answer.sdp)
          return
        }
        await pc.setRemoteDescription({type:'answer',sdp:answer.sdp})
        if(!current()||this.state==='online')return
        this.set('connecting')
        setTimeout(()=>{if(this.state!=='online')down()},17000)
        return
      }
    }
  }
  ready(key){
    if(!/^[0-9a-f]{40}$/.test(key))throw Error('Invalid key')
    this.key=key;localStorage.setItem(this.storage,key)
    this.known=true;this.qr=this.pending=null
    this.set('online');this.ui.up()
  }
  send(m){
    if(this.dc?.readyState!=='open')return false
    this.dc.send(m instanceof ArrayBuffer?m:JSON.stringify(m))
    return true
  }
}
