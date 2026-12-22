import {createHmac,timingSafeEqual} from 'node:crypto'
const hmac=(key,msg)=>createHmac('sha256',key).update(msg).digest('hex')
const integer=x=>Number.isSafeInteger(x)&&x>=0
const macOK=(a,b)=>typeof a==='string'&&a.length===64&&/^[0-9a-f]+$/.test(a)&&timingSafeEqual(Buffer.from(a),Buffer.from(b))
const buffer=()=>({head:0,packets:[],rpc:0})
export class RelaySession {
  constructor(key,nonce,offer,answer,now=Date.now){
    this.id=hmac(key,[nonce,offer,answer].join('|'))
    this.keys={host:hmac(key,this.id+'|rpc|host'),phone:hmac(key,this.id+'|rpc|phone')}
    this.queues={host:buffer(),phone:buffer()}
    this.revokedAt=null
    this.now=now
    this.seen={host:now(),phone:now()}
  }
  poll(b,loopback){
    if(b.id!==this.id || !['host','phone'].includes(b.role) || (b.role==='host'&&!loopback))return [403,{}]
    const side=b.role,peer=side==='host'?'phone':'host',out=this.queues[side],incoming=this.queues[peer]
    const key=this.keys[side]
    if(b.forget===true){
      if(!macOK(b.proof,hmac(key,'forget|'+this.id)))return [403,{}]
      if(this.revokedAt===null)this.revokedAt=this.now()
      this.queues={host:buffer(),phone:buffer()}
      return [200,{proof:hmac(key,'forgot|'+this.id)}]
    }
    if(![b.rpc,b.first,b.read].every(integer)||!Array.isArray(b.frames)||b.frames.length>8 ||
      b.frames.some(x=>typeof x!=='string'||x.length<24||x.length>66000))return [400,{}]
    if(!macOK(b.proof,hmac(key,[b.rpc,b.first,b.read,b.frames.length].join('|'))))return [403,{}]
    if(this.revokedAt!==null)return [200,{forgotten:true,proof:hmac(key,'retired|'+b.rpc)}]
    if(this.now()-this.seen[peer]>45000)return [409,{}]
    const end=out.head+out.packets.length
    if(b.rpc<=out.rpc || b.first>end || b.read<incoming.head || b.read>incoming.head+incoming.packets.length)return [409,{}]
    out.rpc=b.rpc;this.seen[side]=this.now()
    incoming.packets.splice(0,b.read-incoming.head)
    incoming.head=b.read
    // Duplicates can arrive after a lost response. Keep only the next consecutive packets.
    const extra=b.frames.slice(Math.max(0,end-b.first),Math.max(0,end-b.first)+Math.max(0,32-out.packets.length))
    out.packets.push(...extra)
    const messages=incoming.packets.slice(0,8),ack=out.head+out.packets.length,first=incoming.head
    return [200,{ack,first,messages,proof:hmac(key,[b.rpc,ack,first,messages.length].join('|'))}]
  }
}
